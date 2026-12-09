export const ROOT_TAB_PATHS = ['/today', '/medicines', '/family', '/reports', '/more', '/login']

/**
 * Pure, testable Android hardware back button state machine.
 * - On sub-screens when history allows going back: navigates back.
 * - On a root tab (or with no history): first press shows a toast; a second press
 *   within `windowMs` (default 2000ms) exits the app.
 */
export function createBackButtonHandler({
  rootPaths = ROOT_TAB_PATHS,
  getPathname,
  canGoBack,
  goBack,
  exitApp,
  showToast,
  now = () => Date.now(),
  windowMs = 2000,
}) {
  let lastRootPressAt = null

  return function handleBackPress(event = {}) {
    const pathname = getPathname()
    const isRoot = rootPaths.includes(pathname)
    const eventCanGoBack = typeof event.canGoBack === 'boolean' ? event.canGoBack : true

    if (!isRoot && eventCanGoBack && canGoBack()) {
      lastRootPressAt = null
      goBack()
      return 'navigated_back'
    }

    const currentTime = now()
    if (lastRootPressAt !== null && currentTime - lastRootPressAt <= windowMs) {
      lastRootPressAt = null
      exitApp()
      return 'exited'
    }

    lastRootPressAt = currentTime
    showToast('Press back again to exit')
    return 'prompted_exit'
  }
}
