import CoreGraphics
import Foundation
import ImageIO

// Checks for targets/widget/WafraLogoLoader.swift, run by main.swift. A stand-in
// for the logo hosts answers every request, so nothing here uses the network.

/// Answers requests by address, and remembers each one.
final class StubHost: URLProtocol {
  enum Answer {
    case image(Data, type: String = "image/webp", length: Int? = nil)
    case status(Int, type: String = "image/webp")
    case redirect(String)
    /// The connection opens and nothing comes.
    case silence
    case offline
  }

  static let lock = NSLock()
  static var answers: [String: Answer] = [:]
  static var requests: [URLRequest] = []

  static func reset(_ answers: [String: Answer]) {
    lock.lock()
    defer { lock.unlock() }
    self.answers = answers
    requests = []
  }

  static var asked: [String] {
    lock.lock()
    defer { lock.unlock() }
    return requests.map { $0.url?.absoluteString ?? "" }
  }

  static func referer(sentTo address: String) -> String? {
    lock.lock()
    defer { lock.unlock() }
    return requests.first { $0.url?.absoluteString == address }?.value(forHTTPHeaderField: "Referer")
  }

  override class func canInit(with request: URLRequest) -> Bool { true }
  override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
  override func stopLoading() {}

  override func startLoading() {
    guard let url = request.url else { return }
    Self.lock.lock()
    Self.requests.append(request)
    let answer = Self.answers[url.absoluteString]
    Self.lock.unlock()
    switch answer {
    case let .image(data, type, length):
      respond(url, 200, type, length ?? data.count)
      // In pieces, as a network delivers it.
      var rest = data[...]
      while !rest.isEmpty {
        client?.urlProtocol(self, didLoad: Data(rest.prefix(64 * 1024)))
        rest = rest.dropFirst(64 * 1024)
      }
      client?.urlProtocolDidFinishLoading(self)
    case let .status(code, type):
      respond(url, code, type, 0)
      client?.urlProtocolDidFinishLoading(self)
    case let .redirect(target):
      let response = HTTPURLResponse(url: url, statusCode: 302, httpVersion: "HTTP/1.1", headerFields: ["Location": target])!
      var next = request
      next.url = URL(string: target)
      client?.urlProtocol(self, wasRedirectedTo: next, redirectResponse: response)
      client?.urlProtocol(self, didReceive: response, cacheStoragePolicy: .notAllowed)
      client?.urlProtocolDidFinishLoading(self)
    case .silence:
      break
    case .offline, nil:
      client?.urlProtocol(self, didFailWithError: URLError(answer == nil ? .fileDoesNotExist : .notConnectedToInternet))
    }
  }

  private func respond(_ url: URL, _ status: Int, _ type: String, _ length: Int) {
    var headers = ["Content-Type": type]
    // -1 stands for a server that doesn't say.
    if length >= 0 { headers["Content-Length"] = String(length) }
    client?.urlProtocol(self, didReceive: HTTPURLResponse(url: url, statusCode: status, httpVersion: "HTTP/1.1", headerFields: headers)!,
                        cacheStoragePolicy: .notAllowed)
  }
}

private func artwork(_ width: Int, _ height: Int) -> Data {
  let context = CGContext(data: nil, width: width, height: height, bitsPerComponent: 8, bytesPerRow: 0,
                          space: CGColorSpace(name: CGColorSpace.sRGB)!, bitmapInfo: CGImageAlphaInfo.premultipliedLast.rawValue)!
  context.setFillColor(red: 0.9, green: 0.1, blue: 0.1, alpha: 1)
  context.fill(CGRect(x: 0, y: 0, width: width, height: height))
  let data = NSMutableData()
  let destination = CGImageDestinationCreateWithData(data, "public.png" as CFString, 1, nil)!
  CGImageDestinationAddImage(destination, context.makeImage()!, nil)
  CGImageDestinationFinalize(destination)
  return data as Data
}

private func bill(_ title: String, _ addresses: String...) -> WafraBill {
  WafraBill(title: title, amountMinor: nil, estimated: false, dueISO: "2026-09-29", due: day("2026-09-29"),
            logoURLs: addresses.map { URL(string: $0)! })
}

private typealias Loaded = (images: [String: CGImage], seconds: TimeInterval, calls: Int)

/// Runs one load to its end and returns what the widget would draw, how long it took, and how often it was told.
private func run(_ answers: [String: StubHost.Answer], cache: URLCache? = nil, attempt: TimeInterval = 0.3, total: TimeInterval = 2,
                 _ start: (WafraLogoLoader, @escaping ([URL: CGImage]) -> Void) -> Void) -> Loaded {
  StubHost.reset(answers)
  let configuration = URLSessionConfiguration.ephemeral
  configuration.protocolClasses = [StubHost.self]
  configuration.urlCache = cache
  let done = DispatchSemaphore(value: 0)
  var images: [URL: CGImage] = [:]
  var calls = 0
  let started = Date()
  start(WafraLogoLoader(configuration: configuration, attemptTime: attempt, totalTime: total)) { loaded in
    calls += 1
    images = loaded
    done.signal()
  }
  check(done.wait(timeout: .now() + 10) == .success, "a load always ends")
  let seconds = Date().timeIntervalSince(started)
  // A late second answer would show up here.
  Thread.sleep(forTimeInterval: 0.05)
  return (Dictionary(uniqueKeysWithValues: images.map { ($0.key.absoluteString, $0.value) }), seconds, calls)
}

private func load(_ bills: [WafraBill], referer: String? = "https://site.test/", attempt: TimeInterval = 0.3, total: TimeInterval = 2,
                  answers: [String: StubHost.Answer]) -> Loaded {
  run(answers, attempt: attempt, total: total) { $0.start(bills, referer: referer, completion: $1) }
}

func checkLogoLoader() {
  let logo = "https://cdn.brandfetch.io/domain/a.test/w/192/h/192/fallback/404?c=x"
  let icon = "https://t3.gstatic.com/faviconV2?url=https%3A%2F%2Fa.test&size=128"
  let app = "https://is1-ssl.mzstatic.com/image/b.jpg"
  let moved = "https://cdn.brandfetch.io/id/abc/w/192/h/192/icon.webp"
  let png = artwork(192, 192)

  var result = load([bill("A", logo, icon), bill("B", app)], answers: [logo: .image(png), app: .image(png, type: "image/jpeg")])
  check(Set(result.images.keys) == [logo, app] && result.calls == 1, "each logo arrives under its first address, told once: \(result.images.keys)")
  check(result.images[logo]?.width == 84 && result.images[logo]?.height == 84, "decoded at the tile's size, 28 pt at 3x")
  check(StubHost.asked.sorted() == [app, logo].sorted(), "one request for each, no fallback needed: \(StubHost.asked)")
  check(StubHost.referer(sentTo: logo) == "https://site.test/", "Brandfetch gets the Referer it asks for")
  check(StubHost.referer(sentTo: app) == nil, "no other host is told where the request comes from")

  result = load([bill("Wide", logo)], answers: [logo: .image(artwork(192, 48))])
  check(result.images[logo]?.width == 84 && result.images[logo]?.height == 21, "a wide logo keeps its shape")

  result = load([bill("Line 1", logo), bill("Line 2", logo)], answers: [logo: .image(png)])
  check(StubHost.asked == [logo] && result.images.count == 1, "two bills of one shop make one request")

  // Redirects: within the allowed hosts, with the Referer kept; nowhere else.
  result = load([bill("A", logo)], answers: [logo: .redirect(moved), moved: .image(png)])
  check(result.images[logo] != nil && StubHost.asked == [logo, moved], "the CDN may point at its own image: \(StubHost.asked)")
  check(StubHost.referer(sentTo: moved) == "https://site.test/", "and is still told the site")
  result = load([bill("A", app)], answers: [app: .redirect(moved), moved: .image(png)])
  check(result.images[app] != nil && StubHost.referer(sentTo: moved) == "https://site.test/", "the Referer follows the host, not the first request")
  for target in ["https://evil.test/x.png", "http://cdn.brandfetch.io/x.png", "https://cdn.brandfetch.io@evil.test/x.png", "https://cdn.brandfetch.io:8443/x.png"] {
    result = load([bill("A", logo)], answers: [logo: .redirect(target), target: .image(png)])
    check(result.images.isEmpty && StubHost.asked == [logo], "never followed: \(target) \(StubHost.asked)")
  }
  result = load([bill("A", logo)], answers: [logo: .redirect(moved), moved: .redirect(logo)])
  check(result.images.isEmpty && StubHost.asked.count <= 6, "a redirect loop ends: \(StubHost.asked.count)")

  // A miss, a wrong answer or a slow one: the next address, then the letter.
  for (name, answer) in [
    ("404", StubHost.Answer.status(404)), ("204", .status(204)), ("a page", .image(Data("<html></html>".utf8), type: "text/html")),
    ("a drawing", .image(Data("<svg/>".utf8), type: "image/svg+xml")), ("not an image", .image(Data("nothing".utf8))),
    ("no type", .image(Data("nothing".utf8), type: "")), ("one pixel", .image(artwork(1, 1))), ("huge", .image(artwork(1025, 8))),
    ("declared too big", .image(png, length: 512 * 1024 + 1)), ("too big, undeclared", .image(png + Data(count: 512 * 1024), length: -1)),
    ("offline", .offline), ("silence", .silence),
  ] {
    result = load([bill("A", logo, icon)], answers: [logo: answer, icon: .image(png, type: "image/png")])
    check(result.images[logo] != nil && StubHost.asked == [logo, icon], "\(name): the site icon is tried next, once: \(StubHost.asked)")
    result = load([bill("A", logo)], answers: [logo: answer])
    check(result.images.isEmpty && StubHost.asked == [logo] && result.calls == 1, "\(name): no other address, so the letter, without asking again: \(StubHost.asked)")
  }
  result = load([bill("A", icon)], answers: [icon: .image(artwork(47, 47), type: "image/png")])
  check(result.images.isEmpty, "a favicon under 48 px would be a blur, so the letter stays, as in the app")
  result = load([bill("A", icon)], answers: [icon: .image(artwork(48, 48), type: "image/png")])
  check(result.images[icon] != nil, "48 px is enough")

  // Time: one slow host can't hold the widget, and what arrived is still drawn.
  result = load([bill("A", logo, icon), bill("B", app)], attempt: 0.2, total: 0.35, answers: [logo: .silence, icon: .silence, app: .image(png)])
  check(Set(result.images.keys) == [app] && result.seconds < 1.5 && result.calls == 1, "the whole load ends on time: \(result.seconds)")
  check(WafraLogoLoader.totalTime <= 5 && WafraLogoLoader.attemptTime * 2 <= WafraLogoLoader.totalTime, "a few seconds, with room for the second address")

  result = load([], answers: [:])
  check(result.images.isEmpty && result.calls == 1 && result.seconds < 0.5 && StubHost.asked.isEmpty, "nothing to load ends at once")
  result = load([bill("A")], answers: [:])
  check(result.images.isEmpty && result.seconds < 0.5 && StubHost.asked.isEmpty, "a bill without an address asks for nothing")

  // For a timeline: only the bills it is about to list, with the snapshot's own Referer.
  let written = "\"logoUrl\":\"\(logo)\","
  let listed = snapshot(hidden: false, extra: ",\"logoReferer\":\"https://site.test/\"", billLogo: written)
  result = run([logo: .image(png)]) { $0.start(for: listed, at: now, completion: $1) }
  check(result.images[logo] != nil && StubHost.referer(sentTo: logo) == "https://site.test/", "a listed bill's logo is loaded")
  result = run([logo: .image(png)]) { $0.start(for: listed, at: day("2026-09-30"), completion: $1) }
  check(result.images.isEmpty && StubHost.asked.isEmpty && result.calls == 1, "a bill that is past asks for nothing: \(StubHost.asked)")
  let early = snapshot(hidden: false, billLogo: written.replacingOccurrences(of: logo, with: app))
  result = run([app: .image(png)]) { $0.start(for: early, at: now.addingTimeInterval(-11 * 60), completion: $1) }
  check(result.images.isEmpty && StubHost.asked.isEmpty && result.calls == 1, "nor does a snapshot the widget won't show: \(StubHost.asked)")

  // Local-only mode, or everything erased: no snapshot, no request, and no logo left behind in the HTTP cache.
  let cache = URLCache(memoryCapacity: 1 << 20, diskCapacity: 0)
  let kept = URLRequest(url: URL(string: logo)!)
  cache.storeCachedResponse(CachedURLResponse(response: URLResponse(url: kept.url!, mimeType: "image/png", expectedContentLength: 4, textEncodingName: nil),
                                              data: Data(count: 4)), for: kept)
  result = run([:], cache: cache) { $0.start(for: listed, at: now, completion: $1) }
  check(cache.cachedResponse(for: kept) != nil, "a load leaves the HTTP cache alone")
  result = run([:], cache: cache) { $0.start(for: nil, at: now, completion: $1) }
  check(result.images.isEmpty && result.calls == 1 && StubHost.asked.isEmpty && cache.cachedResponse(for: kept) == nil, "no snapshot empties it")

  // Only the ordinary HTTP cache, and nothing that identifies the phone.
  let shipped = WafraLogoLoader.configuration
  check(shipped.requestCachePolicy == .useProtocolCachePolicy && shipped.urlCache === URLCache.shared, "the system's own HTTP cache")
  check(shipped.httpCookieStorage == nil && !shipped.httpShouldSetCookies && shipped.urlCredentialStorage == nil, "no cookies, no credentials")
}
