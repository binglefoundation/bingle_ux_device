// When the chat header is compact (#42): on Android in landscape, while a docked
// keyboard covers the bottom of the screen. A tablet or phone held sideways then has
// little height left, so the header keeps only the back button, the contact's name,
// the connection indicator and the menu. A floating keyboard covers no inset, so it
// leaves the header as it is; iOS keeps its header everywhere.
export const isCompactChatHeader = ({
  os,
  width,
  height,
  keyboardCoversInset,
}: {
  readonly os: string;
  readonly width: number;
  readonly height: number;
  readonly keyboardCoversInset: boolean;
}): boolean => os === 'android' && width > height && keyboardCoversInset;
