const { notarize } = require('@electron/notarize');
const path = require('path');

/**
 * Notarize the macOS app after signing.
 *
 * This script is called by electron-builder via the `afterSign` hook.
 * 
 * Required environment variables:
 *   APPLE_ID                    – Your Apple ID email
 *   APPLE_APP_SPECIFIC_PASSWORD – App-specific password (generate at appleid.apple.com)
 *   APPLE_TEAM_ID               – Your Apple Developer Team ID
 */
exports.default = async function notarizing(context) {
    const { electronPlatformName, appOutDir } = context;

    // Only notarize macOS builds
    if (electronPlatformName !== 'darwin') {
        console.log('Skipping notarization — not macOS');
        return;
    }

    // Check if notarization is explicitly skipped
    if (process.env.SKIP_NOTARIZE === 'true') {
        console.log('⏭️  Skipping notarization — SKIP_NOTARIZE=true');
        return;
    }

    const appName = context.packager.appInfo.productFilename;
    const appPath = path.join(appOutDir, `${appName}.app`);

    const appleId = process.env.APPLE_ID;
    const appleIdPassword = process.env.APPLE_APP_SPECIFIC_PASSWORD || process.env.APPLE_APP_PASSWORD;
    const teamId = process.env.APPLE_TEAM_ID;

    if (!appleId || !appleIdPassword || !teamId) {
        console.warn('⚠️  Skipping notarization — missing env vars');
        console.warn('   Required: APPLE_ID, APPLE_APP_SPECIFIC_PASSWORD, APPLE_TEAM_ID');
        return;
    }

    console.log(`Notarizing ${appPath}...`);
    console.log(`Using Apple ID: ${appleId}`);
    console.log(`Team ID: ${teamId}`);

    try {
        await notarize({
            appPath,
            appleId,
            appleIdPassword,
            teamId,
        });
        console.log('✅ Notarization complete!');
    } catch (error) {
        console.error('❌ Notarization failed:', error.message);

        // If it's an agreement issue, don't fail the build
        if (error.message && error.message.includes('agreement')) {
            console.warn('⚠️  Apple Developer agreement needs to be accepted at https://developer.apple.com');
            console.warn('   The DMG is still code-signed, but NOT notarized.');
            console.warn('   Users may need to right-click → Open to bypass Gatekeeper.');
            return; // Don't throw — let the build succeed
        }

        // For other errors, still fail
        throw error;
    }
};
