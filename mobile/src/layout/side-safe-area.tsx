import { createContext, useContext, useMemo, type ReactNode } from 'react'
import { Platform, StyleSheet, View } from 'react-native'
import {
  SafeAreaFrameContext,
  SafeAreaInsetsContext,
  SafeAreaProvider,
  useSafeAreaFrame,
  useSafeAreaInsets,
  type EdgeInsets
} from 'react-native-safe-area-context'

const WindowSafeAreaInsetsContext = createContext<EdgeInsets | null>(null)

// Pad side cutouts/navigation bars once, then expose the padded frame and insets so descendants neither pad twice nor size past it.
// topOffset: height of a bar drawn above this area (Orca Voice reading bar), which already covers the status bar.
export function SideSafeArea({
  children,
  topOffset = 0
}: {
  children: ReactNode
  topOffset?: number
}) {
  const insets = useSafeAreaInsets()
  const frame = useSafeAreaFrame()
  const areaInsets = useMemo(
    () => ({ ...insets, top: Math.max(0, insets.top - topOffset), left: 0, right: 0 }),
    [insets, topOffset]
  )
  const areaFrame = useMemo(
    () => ({
      ...frame,
      x: frame.x + insets.left,
      y: frame.y + topOffset,
      width: Math.max(0, frame.width - insets.left - insets.right),
      height: Math.max(0, frame.height - topOffset)
    }),
    [frame, insets.left, insets.right, topOffset]
  )
  const area = (
    <WindowSafeAreaInsetsContext.Provider value={insets}>
      <SafeAreaFrameContext.Provider value={areaFrame}>
        <SafeAreaInsetsContext.Provider value={areaInsets}>
          {children}
        </SafeAreaInsetsContext.Provider>
      </SafeAreaFrameContext.Provider>
    </WindowSafeAreaInsetsContext.Provider>
  )
  // Native SafeAreaView measures its nearest native provider, so nest one inside the padding; web reads the adjusted context.
  return (
    <View style={[styles.area, { paddingLeft: insets.left, paddingRight: insets.right }]}>
      {Platform.OS === 'web' ? area : <SafeAreaProvider>{area}</SafeAreaProvider>}
    </View>
  )
}

// Modals own a separate window outside SideSafeArea and need the original window insets.
export function useWindowSafeAreaInsets(): EdgeInsets {
  const insets = useSafeAreaInsets()
  return useContext(WindowSafeAreaInsetsContext) ?? insets
}

const styles = StyleSheet.create({
  area: { flex: 1 }
})
