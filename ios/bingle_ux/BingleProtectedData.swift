import Foundation
import UIKit
import React

// Native module that tells JS when the device's protected data comes and goes
// (issue bingle_ux_rn#142). The sealed state file's key is read from a Keychain item that is
// readable only while the device is unlocked, so:
//
// - `bingle:protectedDataWillBecomeUnavailable` (the device is locking): JS
//   saves and wipes the key from memory (`forgetStateKey`).
// - `bingle:protectedDataDidBecomeAvailable` (unlocked): JS loads a state file
//   that couldn't open because the app launched while the device was locked.
// - `isProtectedDataAvailable` resolves whether it's available now, for a launch
//   that started before JS was listening.
@objc(BingleProtectedData)
class BingleProtectedData: RCTEventEmitter {
  private var hasListeners = false

  override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(onWillBecomeUnavailable(_:)),
      name: UIApplication.protectedDataWillBecomeUnavailableNotification,
      object: nil
    )
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(onDidBecomeAvailable(_:)),
      name: UIApplication.protectedDataDidBecomeAvailableNotification,
      object: nil
    )
  }

  deinit {
    NotificationCenter.default.removeObserver(self)
  }

  override static func requiresMainQueueSetup() -> Bool {
    return true
  }

  override func supportedEvents() -> [String]! {
    return [
      "bingle:protectedDataWillBecomeUnavailable",
      "bingle:protectedDataDidBecomeAvailable",
    ]
  }

  override func startObserving() {
    hasListeners = true
  }

  override func stopObserving() {
    hasListeners = false
  }

  @objc func onWillBecomeUnavailable(_ notification: Notification) {
    if hasListeners {
      sendEvent(withName: "bingle:protectedDataWillBecomeUnavailable", body: [:])
    }
  }

  @objc func onDidBecomeAvailable(_ notification: Notification) {
    if hasListeners {
      sendEvent(withName: "bingle:protectedDataDidBecomeAvailable", body: [:])
    }
  }

  @objc
  func isProtectedDataAvailable(
    _ resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    DispatchQueue.main.async {
      resolve(UIApplication.shared.isProtectedDataAvailable)
    }
  }
}
