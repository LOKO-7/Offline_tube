import SwiftUI
import Capacitor

public struct CapacitorView: UIViewControllerRepresentable {
    public func makeUIViewController(context: Context) -> CAPBridgeViewController {
        AppBridgeViewController()
    }

    public func updateUIViewController(_ vc: CAPBridgeViewController, context: Context) {}
}

/// Registers the app's own plugins (kept in this file so no Xcode project changes are needed).
class AppBridgeViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(RawHttpPlugin())
    }
}

/// Minimal "raw" HTTP for YouTube requests, used instead of CapacitorHttp because CapacitorHttp
/// rewrites responses (parses anything labelled JSON, so YouTube's `)]}'`-prefixed session data is lost),
/// shares cookies with the WebView and may re-encode URLs. This one sends exactly what JS gives it
/// and returns the exact bytes (base64), with no cookies and no cache.
@objc(RawHttpPlugin)
public class RawHttpPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "RawHttpPlugin"
    public let jsName = "RawHttp"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "request", returnType: CAPPluginReturnPromise)
    ]

    private lazy var session: URLSession = {
        let cfg = URLSessionConfiguration.ephemeral
        cfg.httpCookieAcceptPolicy = .never
        cfg.httpShouldSetCookies = false
        cfg.httpCookieStorage = nil
        cfg.urlCache = nil
        cfg.requestCachePolicy = .reloadIgnoringLocalCacheData
        cfg.timeoutIntervalForRequest = 60
        cfg.timeoutIntervalForResource = 600
        return URLSession(configuration: cfg)
    }()

    @objc func request(_ call: CAPPluginCall) {
        guard let urlString = call.getString("url"), let url = URL(string: urlString) else {
            call.reject("Invalid URL")
            return
        }
        var req = URLRequest(url: url)
        req.httpMethod = call.getString("method") ?? "GET"
        if let headers = call.getObject("headers") {
            for (key, value) in headers {
                req.setValue("\(value)", forHTTPHeaderField: key)
            }
        }
        if let body = call.getString("bodyBase64"), let data = Data(base64Encoded: body) {
            req.httpBody = data
        }
        session.dataTask(with: req) { data, response, error in
            if let error = error {
                call.reject(error.localizedDescription)
                return
            }
            guard let http = response as? HTTPURLResponse else {
                call.reject("No HTTP response")
                return
            }
            var headers: [String: String] = [:]
            for (key, value) in http.allHeaderFields {
                headers[String(describing: key).lowercased()] = String(describing: value)
            }
            call.resolve([
                "status": http.statusCode,
                "headers": headers,
                "url": http.url?.absoluteString ?? urlString,
                "bodyBase64": (data ?? Data()).base64EncodedString()
            ])
        }.resume()
    }
}
