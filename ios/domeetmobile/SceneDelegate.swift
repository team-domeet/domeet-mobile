internal import Expo
import KakaoSDKAuth
import UIKit

@objc(SceneDelegate)
class SceneDelegate: ExpoAppSceneDelegate {
  override func scene(_ scene: UIScene, openURLContexts contexts: Set<UIOpenURLContext>) {
    let remaining = contexts.filter { context in
      let url = context.url
      if AuthApi.isKakaoTalkLoginUrl(url) {
        return !AuthController.handleOpenUrl(url: url)
      }
      return true
    }
    if !remaining.isEmpty {
      super.scene(scene, openURLContexts: remaining)
    }
  }
}
