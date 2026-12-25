import CoreGraphics
import Foundation
import ImageIO

/// Loads the logos Coming up draws while WidgetKit waits for its timeline: a
/// widget can't load an image once it is on screen. The addresses come from
/// the snapshot (WafraLogoAddress), and this is the widget's only networking.
///
/// No image is ever saved. The logo host wants its images loaded from its own
/// address, so only the system's ordinary HTTP cache may hold one. Whatever
/// goes wrong, the tile keeps its letter and the next timeline tries again.
///
/// Foundation and ImageIO only, so scripts/test/widget-native checks it on macOS.
final class WafraLogoLoader: NSObject, URLSessionDataDelegate {
  /// WidgetKit gives a timeline a few seconds; after this a letter will do.
  static let totalTime: TimeInterval = 5
  /// Then the second address gets what time is left.
  static let attemptTime: TimeInterval = 2.5
  static let maxBytes = 512 * 1024
  /// A widget has about 30 MB in all; nothing larger than this is decoded.
  static let maxSide = 1024
  /// A smaller site icon would be a blur (MIN_SITE_ICON_PIXELS in the app).
  static let minSiteIconSide = 48
  /// The 28 pt tile on a 3x screen.
  static let pixels = 84
  static let maxRedirects = 4

  /// The ordinary HTTP cache, and nothing that identifies the phone.
  static var configuration: URLSessionConfiguration {
    let configuration = URLSessionConfiguration.default
    configuration.requestCachePolicy = .useProtocolCachePolicy
    configuration.urlCache = .shared
    configuration.httpShouldSetCookies = false
    configuration.httpCookieStorage = nil
    configuration.urlCredentialStorage = nil
    return configuration
  }

  /// One logo on its way: the request being answered and the addresses left to try.
  private final class Logo {
    let key: URL
    var left: [URL]
    var address: URL
    var redirects = 0
    var data = Data()

    init(key: URL, left: [URL]) {
      self.key = key
      self.left = left
      address = key
    }
  }

  private let configuration: URLSessionConfiguration
  private let attemptTime: TimeInterval
  private let totalTime: TimeInterval
  /// Every property below is read and changed here only, delegate calls included.
  private let queue = DispatchQueue(label: "app.wafra.widget.logos")
  private var session: URLSession?
  private var completion: (([URL: CGImage]) -> Void)?
  private var referer: String?
  private var requests: [Int: Logo] = [:]
  private var open = 0
  private var images: [URL: CGImage] = [:]

  init(configuration: URLSessionConfiguration = WafraLogoLoader.configuration,
       attemptTime: TimeInterval = WafraLogoLoader.attemptTime, totalTime: TimeInterval = WafraLogoLoader.totalTime) {
    self.configuration = configuration
    self.attemptTime = attemptTime
    self.totalTime = totalTime
  }

  /// The logos of the bills `snapshot` lists at `now`. No snapshot means
  /// local-only mode or everything erased, so the HTTP cache is emptied too.
  func start(for snapshot: WafraSnapshot?, at now: Date, completion: @escaping ([URL: CGImage]) -> Void) {
    guard let snapshot else {
      configuration.urlCache?.removeAllCachedResponses()
      return completion([:])
    }
    start(snapshot.isFresh(at: now) ? snapshot.upcomingBills(at: now) : [], referer: snapshot.logoReferer, completion: completion)
  }

  /// Calls back once, after `totalTime` at the latest, with the logos that
  /// arrived, each under its bill's first address.
  func start(_ bills: [WafraBill], referer: String?, completion: @escaping ([URL: CGImage]) -> Void) {
    queue.async { [self] in
      self.completion = completion
      self.referer = referer
      var asked = Set<URL>()
      let logos = bills.compactMap { bill -> Logo? in
        guard let first = bill.logoURLs.first, asked.insert(first).inserted else { return nil }
        return Logo(key: first, left: bill.logoURLs)
      }
      open = logos.count
      guard open > 0 else { return finish() }
      let operations = OperationQueue()
      operations.maxConcurrentOperationCount = 1
      operations.underlyingQueue = queue
      // The session keeps this loader alive until finish() ends it.
      session = URLSession(configuration: configuration, delegate: self, delegateQueue: operations)
      queue.asyncAfter(deadline: .now() + totalTime) { [weak self] in self?.finish() }
      logos.forEach(tryNext)
    }
  }

  private func tryNext(_ logo: Logo) {
    guard let session else { return }
    guard !logo.left.isEmpty else { return settle(logo, nil) }
    logo.address = logo.left.removeFirst()
    logo.redirects = 0
    logo.data = Data()
    let task = session.dataTask(with: addressed(URLRequest(url: logo.address)))
    requests[task.taskIdentifier] = logo
    task.resume()
    queue.asyncAfter(deadline: .now() + attemptTime) { [weak self] in self?.giveUp(task) }
  }

  /// This answer is no use, or didn't come in time. Does nothing once it has been settled.
  private func giveUp(_ task: URLSessionTask) {
    guard let logo = requests.removeValue(forKey: task.taskIdentifier) else { return }
    task.cancel()
    tryNext(logo)
  }

  private func settle(_ logo: Logo, _ image: CGImage?) {
    images[logo.key] = image
    open -= 1
    if open == 0 { finish() }
  }

  private func finish() {
    guard let completion else { return }
    self.completion = nil
    requests = [:]
    session?.invalidateAndCancel()
    session = nil
    completion(images)
  }

  private func addressed(_ request: URLRequest) -> URLRequest {
    var request = request
    request.setValue(request.url?.host == WafraLogoAddress.refererHost ? referer : nil, forHTTPHeaderField: "Referer")
    return request
  }

  // MARK: - Answers

  func urlSession(_ session: URLSession, task: URLSessionTask, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, completionHandler: @escaping (URLRequest?) -> Void) {
    guard let logo = requests[task.taskIdentifier], logo.redirects < Self.maxRedirects,
          let url = request.url, WafraLogoAddress.allows(url) else {
      completionHandler(nil)
      return giveUp(task)
    }
    logo.redirects += 1
    completionHandler(addressed(request))
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive response: URLResponse,
                  completionHandler: @escaping (URLSession.ResponseDisposition) -> Void) {
    guard Self.isImage(response) else {
      completionHandler(.cancel)
      return giveUp(dataTask)
    }
    completionHandler(.allow)
  }

  func urlSession(_ session: URLSession, dataTask: URLSessionDataTask, didReceive data: Data) {
    guard let logo = requests[dataTask.taskIdentifier] else { return }
    guard logo.data.count + data.count <= Self.maxBytes else { return giveUp(dataTask) }
    logo.data.append(data)
  }

  func urlSession(_ session: URLSession, task: URLSessionTask, didCompleteWithError error: Error?) {
    guard error == nil, let logo = requests[task.taskIdentifier], let image = Self.decode(logo.data, from: logo.address) else {
      return giveUp(task)
    }
    requests[task.taskIdentifier] = nil
    settle(logo, image)
  }

  private static func isImage(_ response: URLResponse) -> Bool {
    guard let http = response as? HTTPURLResponse, http.statusCode == 200, let url = http.url, WafraLogoAddress.allows(url),
          let type = http.mimeType?.lowercased(), type.hasPrefix("image/"), !type.hasPrefix("image/svg") else { return false }
    return http.expectedContentLength <= Int64(maxBytes)
  }

  /// The image at the tile's size, or nil when it is too small to be sharp or too large to decode here.
  private static func decode(_ data: Data, from address: URL) -> CGImage? {
    guard let source = CGImageSourceCreateWithData(data as CFData, [kCGImageSourceShouldCache: false] as CFDictionary),
          let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [CFString: Any],
          let width = properties[kCGImagePropertyPixelWidth] as? Int,
          let height = properties[kCGImagePropertyPixelHeight] as? Int,
          min(width, height) >= (address.host == WafraLogoAddress.siteIconHost ? minSiteIconSide : 2),
          max(width, height) <= maxSide
    else { return nil }
    return CGImageSourceCreateThumbnailAtIndex(source, 0, [
      kCGImageSourceCreateThumbnailFromImageAlways: true,
      kCGImageSourceCreateThumbnailWithTransform: true,
      kCGImageSourceShouldCacheImmediately: true,
      kCGImageSourceThumbnailMaxPixelSize: pixels,
    ] as CFDictionary)
  }
}
