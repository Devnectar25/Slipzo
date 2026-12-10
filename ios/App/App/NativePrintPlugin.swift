import UIKit
import WebKit
import Capacitor

/// Prints HTML receipts through iOS's native AirPrint / Print sheet (`UIPrintInteractionController`),
/// matching Android's `NativePrintPlugin` contract (`{ printed, cancelled, failed }`).
@objc(NativePrintPlugin)
public class NativePrintPlugin: CAPPlugin, CAPBridgedPlugin, WKNavigationDelegate {
    public let identifier = "NativePrintPlugin"
    public let jsName = "NativePrint"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "print", returnType: CAPPluginReturnPromise)
    ]

    private var printWebView: WKWebView?
    private var pendingCall: CAPPluginCall?
    private var pendingJobName: String = "BillQT receipt"
    private var pendingIsA4: Bool = false

    @objc func print(_ call: CAPPluginCall) {
        guard let html = call.getString("html"), !html.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty else {
            call.reject("Nothing to print")
            return
        }

        let jobName = call.getString("jobName") ?? "BillQT receipt"
        let isA4 = call.getBool("isA4") ?? false

        DispatchQueue.main.async { [weak self] in
            guard let self = self else { return }
            self.cleanup()
            self.pendingCall = call
            self.pendingJobName = jobName
            self.pendingIsA4 = isA4

            let web = WKWebView(frame: CGRect(x: 0, y: 0, width: isA4 ? 595 : 300, height: 842))
            web.navigationDelegate = self
            self.printWebView = web

            let baseUrl = self.bridge?.config.localURL ?? URL(string: "https://localhost/")!
            web.loadHTMLString(html, baseURL: baseUrl)
        }
    }

    public func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        DispatchQueue.main.asyncAfter(deadline: .now() + 0.35) { [weak self] in
            self?.presentPrintSheet(webView: webView)
        }
    }

    public func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {
        finishWithError(error.localizedDescription)
    }

    public func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        finishWithError(error.localizedDescription)
    }

    private func presentPrintSheet(webView: WKWebView) {
        guard let call = pendingCall else {
            cleanup()
            return
        }

        guard UIPrintInteractionController.isPrintingAvailable else {
            finishWithError("Printing is not available on this device")
            return
        }

        let controller = UIPrintInteractionController.shared
        let printInfo = UIPrintInfo(dictionary: nil)
        printInfo.jobName = pendingJobName
        printInfo.outputType = pendingIsA4 ? .general : .grayscale
        controller.printInfo = printInfo
        controller.printFormatter = webView.viewPrintFormatter()

        let completion: UIPrintInteractionController.CompletionHandler = { [weak self] _, completed, error in
            DispatchQueue.main.async {
                if let error = error {
                    call.resolve([
                        "printed": false,
                        "cancelled": false,
                        "failed": true,
                        "error": error.localizedDescription
                    ])
                } else {
                    call.resolve([
                        "printed": completed,
                        "cancelled": !completed,
                        "failed": false
                    ])
                }
                self?.pendingCall = nil
                self?.cleanup()
            }
        }

        if UIDevice.current.userInterfaceIdiom == .pad, let hostView = bridge?.viewController?.view {
            let rect = CGRect(x: hostView.bounds.midX, y: hostView.bounds.midY, width: 1, height: 1)
            controller.present(from: rect, in: hostView, animated: true, completionHandler: completion)
        } else {
            controller.present(animated: true, completionHandler: completion)
        }
    }

    private func finishWithError(_ message: String) {
        pendingCall?.reject(message)
        pendingCall = nil
        cleanup()
    }

    private func cleanup() {
        printWebView?.stopLoading()
        printWebView?.navigationDelegate = nil
        printWebView = nil
    }
}

/// Custom Capacitor ViewController that registers BillQT's native iOS plugins.
public class BillqtViewController: CAPBridgeViewController {
    override open func capacitorDidLoad() {
        bridge?.registerPluginInstance(NativePrintPlugin())
    }
}
