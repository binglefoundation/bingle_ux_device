import Foundation
import UIKit
import React
#if canImport(DeclaredAgeRange)
import DeclaredAgeRange
#endif

// Reads the user's age range from the App Store with Apple's Declared Age
// Range framework (#54), for flavours that set `age_restrictions`.
//
// - `requirements` says whether the user's region requires the app to ask
//   (iOS 26.4 and later report it as a regulatory feature; iOS 26.2 and 26.3
//   only say whether the account is eligible for age features). On older iOS
//   versions the framework is missing or can't say, so it reports
//   `available: false`.
// - `requestAgeRange` shows the system sheet with gates at 13, 16 and 18, and
//   reports whether the user shared a range, its bounds, and whether a parent
//   has turned on Communication Limits (#56).
//
// The app still runs on iOS 15.1 and later. The linker weak-links the
// framework because the deployment target is older than it, so the app starts
// on iOS versions without it.
@objc(BingleAgeRange)
class BingleAgeRange: NSObject {
  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc(requirements:rejecter:)
  func requirements(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    #if canImport(DeclaredAgeRange)
    if #available(iOS 26.4, *) {
      Task {
        do {
          let features = try await AgeRangeService.shared.requiredRegulatoryFeatures
          resolve([
            "available": true,
            "required": features.contains(.declaredAgeRangeRequired),
            "features": features.map(Self.featureName).sorted(),
          ])
        } catch {
          reject("age_range_requirements", String(describing: error), error)
        }
      }
      return
    }
    if #available(iOS 26.2, *) {
      Task {
        do {
          let eligible = try await AgeRangeService.shared.isEligibleForAgeFeatures
          resolve(["available": true, "required": eligible, "features": []])
        } catch {
          reject("age_range_requirements", String(describing: error), error)
        }
      }
      return
    }
    #endif
    resolve(["available": false, "required": false, "features": []])
  }

  @objc(requestAgeRange:rejecter:)
  func requestAgeRange(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    #if canImport(DeclaredAgeRange)
    if #available(iOS 26.0, *) {
      Task { @MainActor in
        guard let viewController = RCTPresentedViewController() else {
          reject("age_range_no_view", "No view controller to present the age range sheet", nil)
          return
        }
        do {
          let response = try await AgeRangeService.shared.requestAgeRange(
            ageGates: 13, 16, 18, in: viewController)
          switch response {
          case .declinedSharing:
            resolve(["kind": "declined"])
          case .sharing(let range):
            // A missing bound or declaration goes to JS as null.
            let declaration: Any =
              range.ageRangeDeclaration.map(Self.declarationName) ?? NSNull()
            resolve([
              "kind": "shared",
              "lowerBound": range.lowerBound.map { NSNumber(value: $0) } ?? NSNull(),
              "upperBound": range.upperBound.map { NSNumber(value: $0) } ?? NSNull(),
              "declaration": declaration,
              "communicationLimits": range.activeParentalControls.contains(.communicationLimits),
            ])
          @unknown default:
            reject("age_range_unknown", "Unknown age range response", nil)
          }
        } catch let error as AgeRangeService.Error {
          reject(Self.errorCode(error), String(describing: error), error)
        } catch {
          reject("age_range_failed", String(describing: error), error)
        }
      }
      return
    }
    #endif
    resolve(["kind": "unavailable"])
  }

  #if canImport(DeclaredAgeRange)
  @available(iOS 26.4, *)
  private static func featureName(_ feature: AgeRangeService.RegulatoryFeature) -> String {
    switch feature {
    case .declaredAgeRangeRequired:
      return "declaredAgeRangeRequired"
    case .significantAppChangeRequiresParentalConsent:
      return "significantAppChangeRequiresParentalConsent"
    case .significantAppChangeRequiresAdultNotification:
      return "significantAppChangeRequiresAdultNotification"
    @unknown default:
      return "unknown"
    }
  }

  @available(iOS 26.0, *)
  private static func declarationName(_ declaration: AgeRangeService.AgeRangeDeclaration) -> String {
    switch declaration {
    case .selfDeclared:
      return "selfDeclared"
    case .guardianDeclared:
      return "guardianDeclared"
    default:
      // Every other case is a confirmed age: by Apple, by a payment, or by an ID.
      return "confirmed"
    }
  }

  @available(iOS 26.0, *)
  private static func errorCode(_ error: AgeRangeService.Error) -> String {
    switch error {
    case .notAvailable:
      return "age_range_not_available"
    case .invalidRequest:
      return "age_range_invalid_request"
    default:
      // iOS 27 adds invalidAccount, declinedOnboarding and network.
      return "age_range_failed"
    }
  }
  #endif
}
