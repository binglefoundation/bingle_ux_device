import Foundation

// The unread count shared by the app and its Notification Service Extension
// through an App Group (issue bingle_ux_rn#180, badge part 2).
//
// The app stores its own unread count whenever it sets the badge. While the
// app is closed, the extension adds one for each nudge it shows and sets the
// badge to the result. Opening the app recounts and stores the true count
// again. A nudge stands for one or more messages (the gateway coalesces a
// burst), so the badge is a lower bound until the app recounts.
//
// The App Group's identifier is the `BingleAppGroup` key in each target's
// Info.plist, derived from the flavour's bundle ID.
enum BingleBadgeStore {
  private static let countKey = "unreadBadgeCount"

  private static var defaults: UserDefaults? {
    guard
      let group = Bundle.main.object(forInfoDictionaryKey: "BingleAppGroup") as? String,
      !group.isEmpty
    else {
      return nil
    }
    return UserDefaults(suiteName: group)
  }

  /// Store the app's unread count.
  static func store(_ count: Int) {
    defaults?.set(max(0, count), forKey: countKey)
  }

  /// Add one unread nudge and return the new count, or nil without the App
  /// Group.
  static func increment() -> Int? {
    guard let defaults = defaults else {
      return nil
    }
    let next = max(0, defaults.integer(forKey: countKey)) + 1
    defaults.set(next, forKey: countKey)
    return next
  }
}
