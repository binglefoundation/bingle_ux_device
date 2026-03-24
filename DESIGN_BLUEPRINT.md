# Messaging Application Design Blueprint

This blueprint provides a structural and visual guide for building a messaging application inspired by iOS Messages, Signal, and Facebook Messenger. It is designed to be easily implemented in **Pencil Project** (using stencils and the provided SVGs) and translated into **React Native** code.

## 1. Global Theme
*   **Primary Color:** `#007AFF` (iOS Blue)
*   **Background Color:** `#FFFFFF` (White)
*   **Secondary Background:** `#F2F2F7` (Light Gray / Grouped Background)
*   **Text (Primary):** `#000000`
*   **Text (Secondary):** `#8E8E93` (Gray)
*   **Border Color:** `#C6C6C8`

---

## 2. Screen: Conversation List (Inbox)
The entry point of the app, displaying a list of recent messages.

### Layout Hierarchy
1.  **Header (Sticky)**
    *   **Container:** View (Height: 44px + Notch padding, Row, Space-Between)
    *   **Left:** Text "Edit" (Blue, 17pt)
    *   **Center:** Text "Messages" (Bold, 17pt)
    *   **Right:** Image (`compose_icon.svg`)
2.  **Search Bar**
    *   **Container:** View (Padding: 10px, Background: White)
    *   **Input:** View (Height: 36px, Rounded: 10px, Background: `#E3E3E8`, Row, Padding-Left: 8px)
    *   **Icon:** Magnifying Glass (Grey)
    *   **Text:** "Search" (Grey, 17pt)
3.  **Conversation List**
    *   **Container:** ScrollView / FlatList
    *   **Item Row:**
        *   **Container:** Row (Padding: 10px, Align-Items: Center)
        *   **Left:** Image (`avatar_placeholder.svg`, 50x50 Circle)
        *   **Right (Flex 1, Padding-Left 12px, Border-Bottom 0.5px):**
            *   **Row 1:** Name (Bold, 17pt) + Spacer + Time (Grey, 15pt) + Chevron (Grey)
            *   **Row 2:** Message Preview (Grey, 15pt, NumberOfLines: 2)

### Pencil Project Stencils
*   **Common:** Rectangle (for containers), Text.
*   **Mobile iOS:** Navigation Bar, Search Bar.
*   **Custom:** Use `design_assets/avatar_placeholder.svg` and `design_assets/compose_icon.svg`.

---

## 3. Screen: Chat Screen
The individual conversation view.

### Layout Hierarchy
1.  **Header (Sticky)**
    *   **Container:** Row (Align: Center, Border-Bottom: 0.5px)
    *   **Left:** Image (`back_icon.svg`) + Text "Messages" (Blue)
    *   **Center:** Column (Avatar 30x30 + Name Bold 13pt)
    *   **Right:** Image (`info_icon.svg`)
2.  **Message Thread**
    *   **Container:** ScrollView (Inverted in React Native for better performance)
    *   **Sent Bubble (Right Aligned):**
        *   **Container:** View (Max-Width: 75%, Margin-Top: 4px, Padding: 10px, Background: `#007AFF`, Rounded: 18px, Border-Bottom-Right: 4px)
        *   **Text:** White, 17pt.
    *   **Received Bubble (Left Aligned):**
        *   **Container:** View (Max-Width: 75%, Margin-Top: 4px, Padding: 10px, Background: `#E5E5EA`, Rounded: 18px, Border-Bottom-Left: 4px)
        *   **Text:** Black, 17pt.
3.  **Input Toolbar (Sticky Bottom)**
    *   **Container:** View (Row, Align: Center, Padding: 8px, Background: `#F9F9F9`, Border-Top: 0.5px)
    *   **Left Action:** Image (`camera_icon.svg`) and/or `attachment_icon.svg`.
    *   **Input Field:** View (Flex: 1, Height: 36px, Rounded: 18px, Border: 1px `#C6C6C8`, Background: White, Padding-Left: 12px)
    *   **Right Action:** Image (`send_icon.svg`).

---

## 4. Interaction Logic
*   **Navigation:** Tapping a row in "Conversation List" pushes the "Chat Screen".
*   **Back Button:** Pops the "Chat Screen" to return to "Conversation List".
*   **Text Input:** The Input Toolbar should stay above the keyboard when it's active (`KeyboardAvoidingView` in React Native).

## 5. React Native Tips
*   **Icons:** Use `react-native-svg` to render the provided SVG files.
*   **Lists:** Use `FlatList` for the conversation list.
*   **Bubbles:** Use `borderRadius: 18` and specific corner overrides (e.g., `borderBottomRightRadius: 4` for sent messages) to get the "tail" effect.
*   **Blur:** Use `Expo-Blur` or `react-native-blur` for the iOS-style translucent header effect.
