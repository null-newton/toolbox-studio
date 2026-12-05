// What the shell offers to the tool it hosts. Tools stay mounted after they are first opened (so a running job survives
// switching tools), which is why they need to know whether they are the one on screen.
import { createContext, useContext } from 'react'

export interface ToolHost {
  /** True while this tool is on screen. Ignore global keyboard shortcuts while false. */
  active: boolean
  /** Mark the tool busy (scanning, exporting…): the shell then holds back installing an app update, which restarts the app. */
  setBusy: (busy: boolean) => void
}

export const ToolHostContext = createContext<ToolHost>({ active: true, setBusy: () => {} })
export const useToolHost = () => useContext(ToolHostContext)
