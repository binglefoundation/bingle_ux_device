import UserNotifications

// Sets the app icon badge on a nudge that arrives while the app is closed
// (issue bingle_ux_rn#180, badge part 2). The gateway marks the nudge `mutable-content`, so
// iOS passes it here before showing it. Only the badge changes: the nudge
// stays content-free, and any other notification is shown as it came.
class NotificationService: UNNotificationServiceExtension {
  private var contentHandler: ((UNNotificationContent) -> Void)?
  private var bestAttempt: UNMutableNotificationContent?

  override func didReceive(
    _ request: UNNotificationRequest,
    withContentHandler contentHandler: @escaping (UNNotificationContent) -> Void
  ) {
    guard
      request.content.userInfo["type"] as? String == "nudge",
      let content = request.content.mutableCopy() as? UNMutableNotificationContent
    else {
      contentHandler(request.content)
      return
    }
    self.contentHandler = contentHandler
    bestAttempt = content
    if let count = BingleBadgeStore.increment() {
      content.badge = NSNumber(value: count)
    }
    contentHandler(content)
  }

  // iOS is about to give up on the extension: show what we have.
  override func serviceExtensionTimeWillExpire() {
    if let contentHandler = contentHandler, let bestAttempt = bestAttempt {
      contentHandler(bestAttempt)
    }
  }
}
