package com.akchadas.budget;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.NetworkInterface;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Enumeration;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.ConcurrentLinkedQueue;

/**
 * Lightweight embedded HTTP server for direct Wi-Fi LAN sync on Android.
 */
@CapacitorPlugin(name = "WifiSync")
public class WifiSyncPlugin extends Plugin {
    private volatile ServerSocket serverSocket;
    private volatile boolean running = false;
    private int currentPort = 38421;
    private String currentToken = "";
    private String currentIp = "";
    private volatile String latestSnapshot = "{}";
    private final ConcurrentLinkedQueue<String> pendingMerges = new ConcurrentLinkedQueue<>();

    @PluginMethod
    public void startServer(PluginCall call) {
        int port = call.getInt("port", 38421);
        String token = call.getString("token", "");
        stopInternal();

        try {
            currentPort = port;
            currentToken = token != null ? token : "";
            currentIp = detectWifiIp();
            serverSocket = new ServerSocket(currentPort);
            running = true;

            Thread acceptThread = new Thread(this::acceptLoop, "akchadas-WifiSync");
            acceptThread.setDaemon(true);
            acceptThread.start();

            call.resolve(buildStatus());
        } catch (Exception e) {
            running = false;
            call.reject("Failed to start Android Wi-Fi server: " + e.getMessage(), e);
        }
    }

    @PluginMethod
    public void stopServer(PluginCall call) {
        stopInternal();
        JSObject res = new JSObject();
        res.put("running", false);
        call.resolve(res);
    }

    @PluginMethod
    public void getStatus(PluginCall call) {
        call.resolve(buildStatus());
    }

    @PluginMethod
    public void updateSnapshot(PluginCall call) {
        String payload = call.getString("payload", "{}");
        latestSnapshot = payload != null ? payload : "{}";
        JSObject res = new JSObject();
        res.put("ok", true);
        call.resolve(res);
    }

    @PluginMethod
    public void consumePendingMerge(PluginCall call) {
        String pending = pendingMerges.poll();
        JSObject res = new JSObject();
        if (pending != null) {
            res.put("hasPending", true);
            res.put("payload", pending);
        } else {
            res.put("hasPending", false);
        }
        call.resolve(res);
    }

    private JSObject buildStatus() {
        JSObject st = new JSObject();
        st.put("running", running);
        st.put("ip", running ? currentIp : "");
        st.put("port", currentPort);
        st.put("url", running ? ("http://" + currentIp + ":" + currentPort) : "");
        st.put("token", running ? currentToken : "");
        return st;
    }

    private void stopInternal() {
        running = false;
        if (serverSocket != null) {
            try {
                serverSocket.close();
            } catch (Exception ignored) {
            }
            serverSocket = null;
        }
    }

    private void acceptLoop() {
        while (running && serverSocket != null && !serverSocket.isClosed()) {
            try {
                Socket client = serverSocket.accept();
                Thread worker = new Thread(() -> handleClient(client), "akchadas-WifiClient");
                worker.setDaemon(true);
                worker.start();
            } catch (Exception ignored) {
                if (!running) break;
            }
        }
    }

    private void handleClient(Socket socket) {
        try (Socket s = socket) {
            s.setSoTimeout(15000);
            InputStream rawIn = new BufferedInputStream(s.getInputStream());
            OutputStream out = s.getOutputStream();

            String requestLine = readLine(rawIn);
            if (requestLine == null || requestLine.isEmpty()) return;
            String[] parts = requestLine.split(" ");
            String method = parts.length > 0 ? parts[0] : "GET";
            String path = parts.length > 1 ? parts[1] : "/";

            Map<String, String> headers = new HashMap<>();
            String line;
            while ((line = readLine(rawIn)) != null && !line.isEmpty()) {
                int idx = line.indexOf(':');
                if (idx > 0) {
                    headers.put(line.substring(0, idx).trim().toLowerCase(), line.substring(idx + 1).trim());
                }
            }

            if ("OPTIONS".equalsIgnoreCase(method)) {
                writeResponse(out, 204, "No Content", "");
                return;
            }

            if ("GET".equalsIgnoreCase(method) && "/api/wifi/ping".equals(path)) {
                writeResponse(out, 200, "OK", "{\"ok\":true,\"app\":\"akchadas-android-wifi\"}");
                return;
            }

            if ("POST".equalsIgnoreCase(method) && "/api/wifi/merge".equals(path)) {
                String reqToken = headers.getOrDefault("x-akchadas-token", headers.getOrDefault("x-finpulse-token", ""));
                if (!currentToken.isEmpty() && !currentToken.equals(reqToken)) {
                    writeResponse(out, 403, "Forbidden", "{\"ok\":false,\"message\":\"Invalid pairing token\"}");
                    return;
                }

                int contentLength = 0;
                try {
                    contentLength = Integer.parseInt(headers.getOrDefault("content-length", "0"));
                } catch (NumberFormatException ignored) {
                }

                byte[] bodyBytes = new byte[contentLength];
                int readTotal = 0;
                while (readTotal < contentLength) {
                    int n = rawIn.read(bodyBytes, readTotal, contentLength - readTotal);
                    if (n < 0) break;
                    readTotal += n;
                }

                String bodyStr = new String(bodyBytes, 0, readTotal, StandardCharsets.UTF_8);
                JSONObject reqJson = new JSONObject(bodyStr);
                JSONObject incomingDoc = reqJson.has("document") ? reqJson.getJSONObject("document") : reqJson;
                pendingMerges.add(incomingDoc.toString());

                String respJson = "{\"ok\":true,\"document\":" + latestSnapshot + "}";
                writeResponse(out, 200, "OK", respJson);
                return;
            }

            writeResponse(out, 404, "Not Found", "{\"ok\":false,\"message\":\"Not found\"}");
        } catch (Exception ignored) {
        }
    }

    private String readLine(InputStream in) throws Exception {
        ByteArrayOutputStream baos = new ByteArrayOutputStream();
        int b;
        while ((b = in.read()) != -1) {
            if (b == '\n') break;
            if (b != '\r') baos.write(b);
        }
        if (b == -1 && baos.size() == 0) return null;
        return baos.toString("UTF-8");
    }

    private void writeResponse(OutputStream out, int code, String status, String body) throws Exception {
        byte[] bytes = body.getBytes(StandardCharsets.UTF_8);
        String header =
                "HTTP/1.1 " + code + " " + status + "\r\n" +
                "Content-Type: application/json; charset=utf-8\r\n" +
                "Access-Control-Allow-Origin: *\r\n" +
                "Access-Control-Allow-Headers: Content-Type, X-Akchadas-Token, X-FinPulse-Token\r\n" +
                "Access-Control-Allow-Methods: GET, POST, OPTIONS\r\n" +
                "Content-Length: " + bytes.length + "\r\n" +
                "Connection: close\r\n\r\n";
        out.write(header.getBytes(StandardCharsets.UTF_8));
        out.write(bytes);
        out.flush();
    }

    private String detectWifiIp() {
        try {
            Enumeration<NetworkInterface> interfaces = NetworkInterface.getNetworkInterfaces();
            for (NetworkInterface ni : Collections.list(interfaces)) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InetAddress addr : Collections.list(ni.getInetAddresses())) {
                    if (!addr.isLoopbackAddress() && addr instanceof Inet4Address) {
                        String ip = addr.getHostAddress();
                        if (ip != null && !ip.startsWith("127.")) return ip;
                    }
                }
            }
        } catch (Exception ignored) {
        }
        return "127.0.0.1";
    }
}
