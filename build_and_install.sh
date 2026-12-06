#!/bin/zsh
set -euo pipefail

cd /Users/joehagerman/safari_extension

echo "1. Generating SwapGuard icons..."
swift generate_icons.swift

echo "2. Syncing extension resources into Xcode project..."
rsync -av --delete /Users/joehagerman/safari_extension/extension/ "/Users/joehagerman/safari_extension/SwapGuard/SwapGuard Extension/Resources/"

echo "3. Building SwapGuard.app (Sign to Run Locally)..."
xcodebuild \
  -project "/Users/joehagerman/safari_extension/SwapGuard/SwapGuard.xcodeproj" \
  -scheme "SwapGuard" \
  -configuration Release \
  -derivedDataPath "/Users/joehagerman/safari_extension/SwapGuard/build" \
  CODE_SIGN_IDENTITY="-" \
  CODE_SIGNING_REQUIRED=NO \
  CODE_SIGNING_ALLOWED=YES \
  build

APP_PATH="/Users/joehagerman/safari_extension/SwapGuard/build/Build/Products/Release/SwapGuard.app"
rm -rf "/Users/joehagerman/safari_extension/SwapGuard.app" "/Applications/SwapGuard.app"
mv "$APP_PATH" "/Applications/SwapGuard.app"

echo "4. Registering SwapGuard Safari Extension with LaunchServices & pluginkit..."
/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f -R -trusted "/Applications/SwapGuard.app" || true
pluginkit -a "/Applications/SwapGuard.app/Contents/PlugIns/SwapGuard Extension.appex" || true
pluginkit -e use -i com.joehagerman.SwapGuard.Extension || true

echo "✅ SwapGuard.app built, installed to /Applications/SwapGuard.app, and registered with Safari!"
