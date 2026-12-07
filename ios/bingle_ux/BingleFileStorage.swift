import Foundation
import React
import os

// Native module for how the app's files are stored (issues bingle_ux_rn#37 and bingle_ux_rn#143).
// react-native-fs can't set a file protection class or the backup flag, so:
//
// - `setProtectionClass(path)` gives a directory, and everything already in it,
//   `NSFileProtectionCompleteUntilFirstUserAuthentication`. A file created in
//   the directory afterwards takes the directory's class, including the temp
//   file the engine renames over the state file on each save.
// - `setExcludedFromBackup(path, excluded)` sets `NSURLIsExcludedFromBackupKey`.
//   On a directory it covers everything inside, so it survives those renames.
// - `protectionClass(path)` and `isExcludedFromBackup(path)` read them back, to
//   check on a device. Each change and reading is also logged here: a release
//   build doesn't send JS console output to the device log.
@objc(BingleFileStorage)
class BingleFileStorage: NSObject {
  private static let log = Logger(subsystem: "com.bingle.bingle-ux", category: "BingleFileStorage")

  @objc static func requiresMainQueueSetup() -> Bool {
    return false
  }

  @objc
  func setProtectionClass(
    _ path: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    let fileManager = FileManager.default
    let attributes: [FileAttributeKey: Any] = [
      .protectionKey: FileProtectionType.completeUntilFirstUserAuthentication
    ]
    do {
      try fileManager.setAttributes(attributes, ofItemAtPath: path)
      if let contents = fileManager.enumerator(atPath: path) {
        for case let name as String in contents {
          try fileManager.setAttributes(
            attributes, ofItemAtPath: (path as NSString).appendingPathComponent(name))
        }
      }
      Self.log.notice("set protection class on \(path, privacy: .public)")
      resolve(nil)
    } catch {
      reject("BINGLE_FILE_STORAGE", "Could not set the protection class of \(path): \(error)", error)
    }
  }

  @objc
  func setExcludedFromBackup(
    _ path: String,
    excluded: Bool,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    var url = URL(fileURLWithPath: path)
    var values = URLResourceValues()
    values.isExcludedFromBackup = excluded
    do {
      try url.setResourceValues(values)
      Self.log.notice("excluded from backup \(excluded, privacy: .public): \(path, privacy: .public)")
      resolve(nil)
    } catch {
      reject("BINGLE_FILE_STORAGE", "Could not set the backup flag of \(path): \(error)", error)
    }
  }

  @objc
  func protectionClass(
    _ path: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    do {
      let attributes = try FileManager.default.attributesOfItem(atPath: path)
      let value = (attributes[.protectionKey] as? FileProtectionType)?.rawValue
      Self.log.notice("protection class of \(path, privacy: .public): \(value ?? "none", privacy: .public)")
      resolve(value)
    } catch {
      reject("BINGLE_FILE_STORAGE", "Could not read the protection class of \(path): \(error)", error)
    }
  }

  @objc
  func isExcludedFromBackup(
    _ path: String,
    resolver resolve: @escaping RCTPromiseResolveBlock,
    rejecter reject: @escaping RCTPromiseRejectBlock
  ) {
    do {
      let values = try URL(fileURLWithPath: path).resourceValues(forKeys: [.isExcludedFromBackupKey])
      let excluded = values.isExcludedFromBackup ?? false
      Self.log.notice("is excluded from backup \(path, privacy: .public): \(excluded, privacy: .public)")
      resolve(excluded)
    } catch {
      reject("BINGLE_FILE_STORAGE", "Could not read the backup flag of \(path): \(error)", error)
    }
  }
}
