#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(cd "$SCRIPT_DIR/.." && pwd)"

echo "=================================================="
echo "  akchadas - Android APK Builder"
echo "=================================================="

if [[ -z "${JAVA_HOME:-}" ]] || [[ "$JAVA_HOME" == *"java-27"* ]] || [[ "$JAVA_HOME" == *"java-22"* ]]; then
  for candidate in \
    /usr/lib/jvm/java-17-openjdk \
    /usr/lib/jvm/java-21-openjdk; do
    if [[ -d "$candidate" ]]; then
      export JAVA_HOME="$candidate"
      export PATH="$JAVA_HOME/bin:$PATH"
      break
    fi
  done
fi

export CI=true
export ANDROID_HOME="${ANDROID_HOME:-$HOME/Android/Sdk}"
export ANDROID_SDK_ROOT="$ANDROID_HOME"

echo "Using JAVA_HOME=$JAVA_HOME"
echo "Using ANDROID_HOME=$ANDROID_HOME"

if [[ ! -d "$ANDROID_HOME" ]]; then
  echo "ERROR: Android SDK not found at $ANDROID_HOME"
  exit 1
fi

cd "$PROJECT_DIR"

echo "[1/6] Building production web assets..."
npm run build

# Re-initialize Android project cleanly if missing or still using old package id
if [[ ! -d "$PROJECT_DIR/android" ]] || ! grep -q "com.akchadas.budget" "$PROJECT_DIR/android/app/build.gradle" 2>/dev/null; then
  echo "[2/6] Initializing clean Capacitor Android project (com.akchadas.budget)..."
  rm -rf "$PROJECT_DIR/android"
  npx cap add android
else
  echo "[2/6] Android project already configured for com.akchadas.budget."
fi

echo "[3/6] Syncing web assets to Android..."
npx cap sync android

echo "[4/6] Generating glass Som launcher icons for Android..."
python3 "$PROJECT_DIR/scripts/generate-android-icons.py"

echo "[5/6] Installing native Android plugins, widget resources & Share-to-App intent filters..."
JAVA_PKG_DIR="$PROJECT_DIR/android/app/src/main/java/com/akchadas/budget"
mkdir -p "$JAVA_PKG_DIR"
cp "$PROJECT_DIR/android-native/"*.java "$JAVA_PKG_DIR/"
if [[ -d "$PROJECT_DIR/android-native/res" ]]; then
  cp -r "$PROJECT_DIR/android-native/res/"* "$PROJECT_DIR/android/app/src/main/res/"
fi

MANIFEST="$PROJECT_DIR/android/app/src/main/AndroidManifest.xml"
python3 - "$MANIFEST" <<'PYEOF'
import sys
from pathlib import Path

p = Path(sys.argv[1])
txt = p.read_text(encoding="utf-8")

perms = [
    '<uses-permission android:name="android.permission.INTERNET" />',
    '<uses-permission android:name="android.permission.ACCESS_NETWORK_STATE" />',
    '<uses-permission android:name="android.permission.ACCESS_WIFI_STATE" />',
    '<uses-permission android:name="android.permission.CAMERA" />',
    '<uses-permission android:name="android.permission.POST_NOTIFICATIONS" />',
    '<uses-feature android:name="android.hardware.camera" android:required="false" />',
]
for perm in perms:
    if perm not in txt:
        txt = txt.replace("</manifest>", f"    {perm}\n</manifest>")

if 'android:usesCleartextTraffic="true"' not in txt:
    txt = txt.replace("<application", '<application android:usesCleartextTraffic="true"', 1)

if 'android:launchMode="singleTask"' not in txt:
    txt = txt.replace(
        'android:name=".MainActivity"',
        'android:name=".MainActivity"\n            android:launchMode="singleTask"',
        1,
    )

if 'android:windowSoftInputMode=' not in txt:
    txt = txt.replace(
        'android:name=".MainActivity"',
        'android:name=".MainActivity"\n            android:windowSoftInputMode="adjustResize"',
        1,
    )

share_filters = """            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="application/pdf" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="image/*" />
            </intent-filter>
            <intent-filter>
                <action android:name="android.intent.action.SEND" />
                <category android:name="android.intent.category.DEFAULT" />
                <data android:mimeType="text/plain" />
            </intent-filter>"""

if 'android.intent.action.SEND' not in txt:
    txt = txt.replace("</activity>", f"{share_filters}\n        </activity>", 1)

receivers = """        <receiver
            android:name=".ReminderReceiver"
            android:exported="false" />
        <receiver
            android:name=".AkchadasWidgetProvider"
            android:exported="false">
            <intent-filter>
                <action android:name="android.appwidget.action.APPWIDGET_UPDATE" />
            </intent-filter>
            <meta-data
                android:name="android.appwidget.provider"
                android:resource="@xml/widget_akchadas_info" />
        </receiver>"""

if 'AkchadasWidgetProvider' not in txt:
    txt = txt.replace("</application>", f"{receivers}\n    </application>", 1)

p.write_text(txt, encoding="utf-8")
PYEOF

printf "sdk.dir=%s\n" "$ANDROID_HOME" > "$PROJECT_DIR/android/local.properties"

if [[ -d "$ANDROID_HOME/platforms/android-35" ]]; then
  sed -i 's/compileSdkVersion = 34/compileSdkVersion = 35/g; s/targetSdkVersion = 34/targetSdkVersion = 35/g' \
    "$PROJECT_DIR/android/variables.gradle" 2>/dev/null || true
fi

echo "[6/6] Compiling Android APK with Gradle..."
cd "$PROJECT_DIR/android"
chmod +x ./gradlew
./gradlew assembleDebug

APK_SRC="$PROJECT_DIR/android/app/build/outputs/apk/debug/app-debug.apk"
mkdir -p "$PROJECT_DIR/dist-android"
rm -f "$PROJECT_DIR/dist-android/FinPulse-debug.apk"
cp "$APK_SRC" "$PROJECT_DIR/dist-android/akchadas.apk"

echo ""
echo "[OK] Android APK built successfully."
echo "   APK path: $PROJECT_DIR/dist-android/akchadas.apk"
echo "   Install via USB: adb install -r \"$PROJECT_DIR/dist-android/akchadas.apk\""
