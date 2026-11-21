import Foundation
import React

// Native module for how Bingler's files are stored (issues #37 and #143).
// react-native-fs can't set a file protection class or the backup flag, so:
//
// - `setProtectionClass(path)` gives a directory, and everything already in it,
//   `NSFileProtectionCompleteUntilFirstUserAuthentication`. A file created in
//   the directory afterwards takes the directory's class, including the temp
//   file the engine renames over the state file on each save.
// - `setExcludedFromBackup(path, excluded)` sets `NSURLIsExcludedFromBackupKey`.
//   On a directory it covers everything inside, so it survives those renames.
// - `protectionClass(path)` and `isExcludedFromBackup(path)` read them back, to
//   check on a device.
@objc(BingleFileStorage)
class BingleFileStorage: NSObject {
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
      resolve((attributes[.protectionKey] as? FileProtectionType)?.rawValue)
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
      resolve(values.isExcludedFromBackup ?? false)
    } catch {
      reject("BINGLE_FILE_STORAGE", "Could not read the backup flag of \(path): \(error)", error)
    }
  }
}
