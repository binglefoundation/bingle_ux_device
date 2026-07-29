import Foundation
import UIKit
import UserNotifications
import React

// Native module bridging APNs registration to JS (issue #10, Part B).
//
// - `requestPermission` (called from JS once the account is ACTIVE) asks for
//   notification authorization and, on grant, registers for remote
//   notifications. The device-token callback lands in AppDelegate, which posts
//   `bingleApnsTokenNotification`.
// - This module observes that notification and forwards the hex token to JS as
//   a `bingle:apnsToken` event; `usePushRegistration` then POSTs it to the
//   notify gateway.
@objc(BingleApns)
class BingleApns: RCTEventEmitter {
  private var hasListeners = false

  override init() {
    super.init()
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(onDeviceToken(_:)),
      name: bingleApnsTokenNotification,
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
    return ["bingle:apnsToken"]
  }

  override func startObserving() {
    hasListeners = true
  }

  override func stopObserving() {
    hasListeners = false
  }

  @objc func requestPermission() {
    UNUserNotificationCenter.current().requestAuthorization(
      options: [.alert, .sound, .badge]
    ) { granted, _ in
      guard granted else { return }
      DispatchQueue.main.async {
        UIApplication.shared.registerForRemoteNotifications()
      }
    }
  }

  @objc private func onDeviceToken(_ note: Notification) {
    guard hasListeners, let token = note.userInfo?["token"] as? String else {
      return
    }
    sendEvent(withName: "bingle:apnsToken", body: ["token": token])
  }
}
