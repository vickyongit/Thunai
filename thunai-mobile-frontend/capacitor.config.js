// Change APP_ID before your first Play Store upload.
// Once an Android app is published on Google Play, its applicationId is permanent.
const APP_ID = 'com.vickyongit.thunai'

/** @type {import('@capacitor/cli').CapacitorConfig} */
module.exports = {
  appId: APP_ID,
  appName: 'THUNAI',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
  plugins: {
    SplashScreen: {
      launchAutoHide: false,
      backgroundColor: '#f8fafc',
      showSpinner: false,
      androidScaleType: 'CENTER_CROP',
    },
    Keyboard: {
      resize: 'body',
      style: 'LIGHT',
      resizeOnFullScreen: true,
    },
    StatusBar: {
      overlaysWebView: false,
      style: 'DARK',
      backgroundColor: '#0f766e',
    },
  },
}
