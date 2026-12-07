import UIKit
import React
import React_RCTAppDelegate
import ReactAppDependencyProvider
import UserNotifications

// Name of the NSNotification carrying the hex APNs device token. AppDelegate
// posts it; the BingleApns native module observes it and forwards it to JS.
// Decoupling via NSNotification keeps AppDelegate free of a compile-time
// dependency on the module (issue bingle_ux_rn#10).
let bingleApnsTokenNotification = Notification.Name("BingleApnsToken")

// Name of the NSNotification signalling that the user tapped a content-free
// nudge (type:"nudge"). AppDelegate posts it; BingleApns forwards it to JS as a
// `bingle:nudgeTap` event which surfaces the transient "checking for messages…"
// affordance and drives the existing engine session to sync (issue bingle_ux_rn#12). Same
// NSNotification decoupling as the token, so AppDelegate needs no dependency on
// the module.
let bingleNudgeTapNotification = Notification.Name("BingleNudgeTap")

// A nudge tap handled before the JS layer was ready to receive the forwarded
// event — typically a cold launch, where the tap is what started the app and
// BingleApns/the RN bridge don't exist yet at post time. BingleApns drains this
// the first time JS attaches its listener so the affordance isn't lost. Kept
// here (not on the module) to preserve the AppDelegate/module decoupling.
var binglePendingNudgeTap = false

@main
class AppDelegate: UIResponder, UIApplicationDelegate, UNUserNotificationCenterDelegate {
  var reactNativeDelegate: ReactNativeDelegate?
  var reactNativeFactory: RCTReactNativeFactory?

  // The app uses the UIScene lifecycle (Info.plist UIApplicationSceneManifest):
  // apps built with the iOS 27 SDK that don't adopt it are stopped at launch on
  // iOS 27. AppDelegate builds the React Native factory here, and SceneDelegate
  // creates the window and starts React Native in it.
  func application(
    _ application: UIApplication,
    didFinishLaunchingWithOptions launchOptions: [UIApplication.LaunchOptionsKey: Any]? = nil
  ) -> Bool {
    let delegate = ReactNativeDelegate()
    let factory = RCTReactNativeFactory(delegate: delegate)
    delegate.dependencyProvider = RCTAppDependencyProvider()

    reactNativeDelegate = delegate
    reactNativeFactory = factory

    // Present nudge banners while the app is foregrounded (eases testing; the
    // tap-handling foreground flow is bingle_ux_rn#12). Permission is requested from JS
    // (BingleApns.requestPermission) once the account is ACTIVE.
    UNUserNotificationCenter.current().delegate = self

    return true
  }

  // APNs handed us a device token — hex-encode and hand it to the JS layer.
  func application(
    _ application: UIApplication,
    didRegisterForRemoteNotificationsWithDeviceToken deviceToken: Data
  ) {
    let token = deviceToken.map { String(format: "%02x", $0) }.joined()
    NotificationCenter.default.post(
      name: bingleApnsTokenNotification,
      object: nil,
      userInfo: ["token": token]
    )
  }

  func application(
    _ application: UIApplication,
    didFailToRegisterForRemoteNotificationsWithError error: Error
  ) {
    NSLog("[apns] registerForRemoteNotifications failed: \(error.localizedDescription)")
  }

  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    willPresent notification: UNNotification,
    withCompletionHandler completionHandler: @escaping (UNNotificationPresentationOptions) -> Void
  ) {
    completionHandler([.banner, .sound])
  }

  // The user tapped a notification. For a content-free nudge (type:"nudge",
  // issue bingle_ux_rn#12) iOS has already foregrounded the app for us; we post the nudge-tap
  // NSNotification so the JS layer runs the existing engine session and shows the
  // "checking for messages…" affordance. Any other notification type is ignored.
  // No background/window machinery is added here (stage-1 §4).
  func userNotificationCenter(
    _ center: UNUserNotificationCenter,
    didReceive response: UNNotificationResponse,
    withCompletionHandler completionHandler: @escaping () -> Void
  ) {
    let userInfo = response.notification.request.content.userInfo
    if userInfo["type"] as? String == "nudge" {
      // Set the pending flag first so a cold-launch tap that beats the JS
      // listener is drained by BingleApns.startObserving; the post handles the
      // warm case where the module is already observing.
      binglePendingNudgeTap = true
      NotificationCenter.default.post(
        name: bingleNudgeTapNotification,
        object: nil
      )
    }
    completionHandler()
  }
}

// Creates the app's single window when UIKit connects its scene, and starts
// React Native in it with the factory AppDelegate built. Kept in this file so
// the Xcode project needs no new source entry.
class SceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene,
          let appDelegate = UIApplication.shared.delegate as? AppDelegate,
          let factory = appDelegate.reactNativeFactory else {
      NSLog("[scene] no window scene or React Native factory; not starting")
      return
    }

    let window = UIWindow(windowScene: windowScene)
    self.window = window

    factory.startReactNative(
      withModuleName: "bingle_ux",
      in: window,
      launchOptions: nil
    )
  }
}

class ReactNativeDelegate: RCTDefaultReactNativeFactoryDelegate {
  override func sourceURL(for bridge: RCTBridge) -> URL? {
    self.bundleURL()
  }

  override func bundleURL() -> URL? {
#if DEBUG
    RCTBundleURLProvider.sharedSettings().jsBundleURL(forBundleRoot: "index")
#else
    Bundle.main.url(forResource: "main", withExtension: "jsbundle")
#endif
  }
}
