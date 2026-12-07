import Foundation
import UIKit
import UserNotifications
import React

// Native module bridging APNs registration to JS (issue bingle_ux_rn#10, Part B).
//
// - `requestPermission` (called from JS once the account is ACTIVE) asks for
//   notification authorization and, on grant, registers for remote
//   notifications. The device-token callback lands in AppDelegate, which posts
//   `bingleApnsTokenNotification`.
// - This module observes that notification and forwards the hex token to JS as
//   a `bingle:apnsToken` event; `usePushRegistration` then POSTs it to the
//   notify gateway.
// - It likewise forwards a tapped nudge (`bingleNudgeTapNotification`, posted by
//   AppDelegate) to JS as a `bingle:nudgeTap` event, which drives the
//   "checking for messages…" affordance (issue bingle_ux_rn#12).
// - `setBadgeCount` sets the app icon badge to the unread count the app works
//   out (issue bingle_ux_rn#180); 0 clears it. It also stores the count for the
//   Notification Service Extension, which adds to it while the app is closed.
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
    NotificationCenter.default.addObserver(
      self,
      selector: #selector(onNudgeTap(_:)),
      name: bingleNudgeTapNotification,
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
    return ["bingle:apnsToken", "bingle:nudgeTap"]
  }

  override func startObserving() {
    hasListeners = true
    // Drain a nudge tap that arrived before JS was listening (cold launch, or a
    // tap that resumed the app before this module re-attached). Delivered now so
    // the affordance still fires (issue bingle_ux_rn#12).
    if binglePendingNudgeTap {
      binglePendingNudgeTap = false
      sendEvent(withName: "bingle:nudgeTap", body: [:])
    }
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

  @objc func setBadgeCount(_ count: NSNumber) {
    let value = max(0, count.intValue)
    BingleBadgeStore.store(value)
    DispatchQueue.main.async {
      if #available(iOS 16.0, *) {
        UNUserNotificationCenter.current().setBadgeCount(value) { error in
          if let error = error {
            NSLog("[BingleApns] setBadgeCount failed: \(error)")
          }
        }
      } else {
        UIApplication.shared.applicationIconBadgeNumber = value
      }
    }
  }

  @objc private func onDeviceToken(_ note: Notification) {
    guard hasListeners, let token = note.userInfo?["token"] as? String else {
      return
    }
    sendEvent(withName: "bingle:apnsToken", body: ["token": token])
  }

  @objc private func onNudgeTap(_ note: Notification) {
    // No listeners yet: leave binglePendingNudgeTap set so startObserving drains
    // it once JS attaches. When listeners are present, forward immediately and
    // clear the flag so it can't double-fire on a later startObserving.
    guard hasListeners else {
      return
    }
    binglePendingNudgeTap = false
    sendEvent(withName: "bingle:nudgeTap", body: [:])
  }
}
