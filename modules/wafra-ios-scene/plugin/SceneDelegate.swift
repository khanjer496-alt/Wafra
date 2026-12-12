#if os(iOS)
import UIKit
import UserNotifications

// Single application scene. The explicit Objective-C name is the class
// UIKit loads from UIApplicationSceneManifest, independent of the target name.
@objc(WafraSceneDelegate)
final class WafraSceneDelegate: UIResponder, UIWindowSceneDelegate {
  var window: UIWindow?

  private var appDelegate: AppDelegate {
    guard let delegate = UIApplication.shared.delegate as? AppDelegate else {
      preconditionFailure("Wafra requires its Expo application delegate")
    }
    return delegate
  }

  func scene(
    _ scene: UIScene,
    willConnectTo session: UISceneSession,
    options connectionOptions: UIScene.ConnectionOptions
  ) {
    guard let windowScene = scene as? UIWindowScene else { return }
    let appDelegate = self.appDelegate
    let existing = appDelegate.window
    let host = existing ?? UIWindow(windowScene: windowScene)
    if existing != nil { host.windowScene = windowScene }
    window = host
    // expo-updates can finish creating the React root after this callback.
    // Its SDK 55 handler also looks up UIApplication.shared.delegate.window.
    appDelegate.window = host

    // Prime Expo Linking's synchronous initial URL before Expo Router mounts.
    // On reconnection the same handlers instead notify the existing JS root.
    let urls = connectionOptions.urlContexts
    let activities = connectionOptions.userActivities
    let activity = activities.first(where: { $0.activityType == NSUserActivityTypeBrowsingWeb }) ?? activities.first
    if !urls.isEmpty {
      self.scene(scene, openURLContexts: urls)
    } else if let activity {
      self.scene(scene, continue: activity)
    }

    if existing != nil {
      host.makeKeyAndVisible()
      return
    }

    // UIApplication still delivers process launches (including background
    // work) to Expo. Only the scene owns UI startup. Also pass the scene's
    // initial URL to RN's launch-options-based Linking implementation.
    var launchOptions = appDelegate.wafraLaunchOptions ?? [:]
    appDelegate.wafraLaunchOptions = nil
    if let context = urls.first {
      launchOptions[.url] = context.url
      launchOptions[.sourceApplication] = context.options.sourceApplication
      launchOptions[.annotation] = context.options.annotation
    } else if let activity {
      launchOptions[.userActivityDictionary] = [
        UIApplication.LaunchOptionsKey.userActivityType.rawValue: activity.activityType,
        "UIApplicationLaunchOptionsUserActivityKey": activity
      ] as [String: Any]
    }
    if let shortcut = connectionOptions.shortcutItem {
      launchOptions[.shortcutItem] = shortcut
    }
    if let request = connectionOptions.notificationResponse?.notification.request,
       request.trigger is UNPushNotificationTrigger {
      launchOptions[.remoteNotification] = request.content.userInfo
    }
    guard let factory = appDelegate.reactNativeFactory else {
      preconditionFailure("Expo did not initialize the React Native factory")
    }
    factory.startReactNative(
      withModuleName: "main",
      in: host,
      launchOptions: launchOptions.isEmpty ? nil : launchOptions)
  }

  func sceneDidDisconnect(_ scene: UIScene) {
    // A disconnected session can return while the process and React tree
    // are alive. Detach the scene but keep that single root in AppDelegate.
    guard let host = window, host.windowScene === scene else { return }
    host.isHidden = true
    host.windowScene = nil
    window = nil
  }

  func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    for context in contexts {
      var options: [UIApplication.OpenURLOptionsKey: Any] = [.openInPlace: context.options.openInPlace]
      options[.sourceApplication] = context.options.sourceApplication
      options[.annotation] = context.options.annotation
      if #available(iOS 14.5, *) { options[.eventAttribution] = context.options.eventAttribution }
      _ = appDelegate.application(UIApplication.shared, open: context.url, options: options)
    }
  }

  func scene(_ scene: UIScene, continue userActivity: NSUserActivity) {
    _ = appDelegate.application(UIApplication.shared, continue: userActivity, restorationHandler: { _ in })
  }

  // UIKit stops calling the four corresponding app-delegate callbacks
  // once a scene owns the UI. Preserve Expo's subscriber and privacy hooks.
  func sceneWillEnterForeground(_ scene: UIScene) {
    appDelegate.applicationWillEnterForeground(UIApplication.shared)
  }

  func sceneDidBecomeActive(_ scene: UIScene) {
    appDelegate.applicationDidBecomeActive(UIApplication.shared)
  }

  func sceneWillResignActive(_ scene: UIScene) {
    appDelegate.applicationWillResignActive(UIApplication.shared)
  }

  func sceneDidEnterBackground(_ scene: UIScene) {
    appDelegate.applicationDidEnterBackground(UIApplication.shared)
  }
}
#endif
