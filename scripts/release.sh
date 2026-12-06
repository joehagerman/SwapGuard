#!/bin/zsh
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

VERSION="${VERSION:-1.0.0}"
SIGNING_IDENTITY="${SIGNING_IDENTITY:-Developer ID Application: Joseph Hagerman (89T293W2TW)}"
NOTARY_PROFILE="${NOTARY_PROFILE:-notary-profile}"

BUILD_DIR="$ROOT_DIR/SwapGuard/build"
DIST_DIR="$ROOT_DIR/dist"
APP_NAME="SwapGuard.app"
APP_PATH="$BUILD_DIR/Build/Products/Release/$APP_NAME"
APPEX_PATH="$APP_PATH/Contents/PlugIns/SwapGuard Extension.appex"
DMG_NAME="SwapGuard-v${VERSION}-macOS.dmg"
ZIP_NAME="SwapGuard-v${VERSION}-macOS.zip"
DMG_PATH="$DIST_DIR/$DMG_NAME"
ZIP_PATH="$DIST_DIR/$ZIP_NAME"

echo "1. Generating icons and syncing extension resources..."
swift "$ROOT_DIR/generate_icons.swift"
rsync -av --delete "$ROOT_DIR/extension/" "$ROOT_DIR/SwapGuard/SwapGuard Extension/Resources/"

echo "2. Building Release binary..."
rm -rf "$BUILD_DIR/Build/Products/Release"
mkdir -p "$DIST_DIR"
rm -f "$DMG_PATH" "$ZIP_PATH"

xcodebuild \
  -project "$ROOT_DIR/SwapGuard/SwapGuard.xcodeproj" \
  -scheme "SwapGuard" \
  -configuration Release \
  -derivedDataPath "$BUILD_DIR" \
  CODE_SIGN_IDENTITY="$SIGNING_IDENTITY" \
  CODE_SIGN_STYLE=Manual \
  CODE_SIGN_INJECT_BASE_ENTITLEMENTS=NO \
  OTHER_CODE_SIGN_FLAGS="--options=runtime --timestamp" \
  build

echo "3. Signing nested binaries and .app bundle inside-out with hardened runtime & timestamp..."
codesign --force --sign "$SIGNING_IDENTITY" --options runtime --timestamp --entitlements "$ROOT_DIR/SwapGuard/SwapGuard Extension/SwapGuard Extension.entitlements" "$APPEX_PATH"
codesign --force --sign "$SIGNING_IDENTITY" --options runtime --timestamp --preserve-metadata=entitlements "$APP_PATH"

echo "4. Creating signed DMG..."
DMG_STAGE="$(mktemp -d)"
cp -R "$APP_PATH" "$DMG_STAGE/$APP_NAME"
ln -s /Applications "$DMG_STAGE/Applications"
hdiutil create -volname "SwapGuard" -srcfolder "$DMG_STAGE" -ov -format UDZO "$DMG_PATH"
rm -rf "$DMG_STAGE"
codesign --force --sign "$SIGNING_IDENTITY" --timestamp "$DMG_PATH"

echo "5. Notarizing DMG with profile '$NOTARY_PROFILE'..."
NOTARY_OUT=$(xcrun notarytool submit "$DMG_PATH" --keychain-profile "$NOTARY_PROFILE" --wait 2>&1) || {
  echo "$NOTARY_OUT"
  SUBMISSION_ID=$(echo "$NOTARY_OUT" | grep -E "id:" | head -n1 | awk '{print $2}')
  if [ -n "${SUBMISSION_ID:-}" ]; then
    echo "Fetching notarization log for $SUBMISSION_ID..."
    xcrun notarytool log "$SUBMISSION_ID" --keychain-profile "$NOTARY_PROFILE" || true
  fi
  exit 1
}
echo "$NOTARY_OUT"

echo "6. Stapling notarization ticket to DMG and .app..."
xcrun stapler staple "$DMG_PATH"
xcrun stapler staple "$APP_PATH"

echo "7. Creating notarized/stapled ZIP archive..."
ditto -c -k --keepParent "$APP_PATH" "$ZIP_PATH"

echo "8. Verifying signatures, stapling, and Gatekeeper assessment..."
codesign --verify --strict --verbose=2 "$APPEX_PATH"
codesign --verify --strict --verbose=2 "$APP_PATH"
xcrun stapler validate "$APP_PATH"
xcrun stapler validate "$DMG_PATH"
spctl --assess --type execute -vv "$APP_PATH"
spctl --assess --type open --context context:primary-signature -vv "$DMG_PATH"

echo "✅ Release artifacts ready in $DIST_DIR:"
ls -lh "$DMG_PATH" "$ZIP_PATH"
