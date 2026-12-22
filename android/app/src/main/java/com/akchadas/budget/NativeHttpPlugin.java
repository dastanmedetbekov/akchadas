package com.akchadas.budget;

import android.util.Base64;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Iterator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * Binary-safe native HTTP/HTTPS Capacitor plugin for isomorphic-git Smart HTTP
 * and LAN Wi-Fi sync with zero CORS or mixed-content restrictions.
 */
@CapacitorPlugin(name = "NativeHttp")
public class NativeHttpPlugin extends Plugin {
    private final ExecutorService executor = Executors.newCachedThreadPool();

    @PluginMethod
    public void request(PluginCall call) {
        final String urlStr = call.getString("url");
        final String method = call.getString("method", "GET");
        final JSObject headersObj = call.getObject("headers", new JSObject());
        final String bodyBase64 = call.getString("bodyBase64");

        if (urlStr == null || urlStr.isEmpty()) {
            call.reject("Missing url");
            return;
        }

        executor.execute(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(urlStr);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod(method);
                conn.setConnectTimeout(20000);
                conn.setReadTimeout(45000);
                conn.setInstanceFollowRedirects(true);
                conn.setUseCaches(false);

                if (headersObj != null) {
                    Iterator<String> keys = headersObj.keys();
                    while (keys.hasNext()) {
                        String key = keys.next();
                        String val = headersObj.getString(key);
                        if (val != null) {
                            conn.setRequestProperty(key, val);
                        }
                    }
                }

                if (bodyBase64 != null && !bodyBase64.isEmpty()) {
                    byte[] bodyBytes = Base64.decode(bodyBase64, Base64.DEFAULT);
                    conn.setDoOutput(true);
                    conn.setFixedLengthStreamingMode(bodyBytes.length);
                    try (OutputStream os = conn.getOutputStream()) {
                        os.write(bodyBytes);
                        os.flush();
                    }
                }

                int statusCode = conn.getResponseCode();
                String statusMsg = conn.getResponseMessage();
                InputStream is = statusCode >= 400 ? conn.getErrorStream() : conn.getInputStream();

                ByteArrayOutputStream baos = new ByteArrayOutputStream();
                if (is != null) {
                    byte[] buf = new byte[8192];
                    int read;
                    while ((read = is.read(buf)) != -1) {
                        baos.write(buf, 0, read);
                    }
                    is.close();
                }

                JSObject respHeaders = new JSObject();
                Map<String, List<String>> headerFields = conn.getHeaderFields();
                if (headerFields != null) {
                    for (Map.Entry<String, List<String>> entry : headerFields.entrySet()) {
                        if (entry.getKey() != null && entry.getValue() != null && !entry.getValue().isEmpty()) {
                            respHeaders.put(entry.getKey().toLowerCase(), String.join(", ", entry.getValue()));
                        }
                    }
                }

                JSObject result = new JSObject();
                result.put("statusCode", statusCode);
                result.put("statusMessage", statusMsg != null ? statusMsg : "");
                result.put("headers", respHeaders);
                result.put("bodyBase64", Base64.encodeToString(baos.toByteArray(), Base64.NO_WRAP));
                result.put("url", conn.getURL().toString());
                call.resolve(result);
            } catch (Exception e) {
                call.reject("NativeHttp request failed: " + e.getMessage(), e);
            } finally {
                if (conn != null) {
                    conn.disconnect();
                }
            }
        });
    }
}
