# Messaging Application Design Blueprint

This blueprint provides a structural and visual guide for building a client for the Bingle protocol (one of several possible protocol clients). It follows the conventions common to messaging apps generally. The visual identity is kept deliberately distinct — Bingle Green theming, green/yellow bubbles, and custom speech-bubble tails — so the app is not confusingly similar to any platform's built-in messaging app (App Store guideline 5.2.5). It is designed to be easily implemented in **Pencil Project** (using stencils and the provided SVGs) and translated into **React Native** code.

The **brand name** shown in-app is configurable at build time (see bingle_ux_rn#46): the open-source default is "Bingle", and proprietary releases layer their own name on top (e.g. "Bingler" for the iOS release). Where this document specifies header text, "Bingle" stands for the configured brand name.

## 1. Global Theme
*   **Primary Color:** `#32a87d` (Bingle Green)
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
    *   **Container:** View (Min-Height: 44px + Notch padding, Row, Space-Between)
    *   **Left:** NAT Status Icon (Zap/Shield/WifiOff/HelpCircle)
    *   **Center:** Text "Bingle" (configured brand name, Bold, 17pt)
    *   **Right:** Image (`compose_icon.svg`)
2.  **Search Bar**
    *   **Container:** View (Padding: 10px, Background: White, Sticky at top)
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
    *   **Container:** Row (Align: Center, Border-Bottom: 0.5px, Min-Height: 44px)
    *   **Left:** Image (`back_icon.svg`) + Text "Bingle" (configured brand name, Bingle Green)
    *   **Center:** Column (Avatar 30x30 + Name Bold 13pt)
    *   **Right:** Image (`info_icon.svg`)
2.  **Message Thread**
    *   **Container:** ScrollView (Inverted in React Native for better performance)
    *   **Sent Bubble (Right Aligned):**
        *   **Container:** View (Max-Width: 75%, Margin-Bottom: 14px, Relative positioning)
        *   **Main Bubble:** View (Padding: 10px, Background: `#c3e3c8`, Rounded: 18px, Border: 1.5px Darker Green)
        *   **Tail:** Two separate circles (Medium and Small) positioned at the bottom right, descending.
        *   **Info Button:** Small icon button (e.g., `info_icon.svg`) anchored near the bubble.
        *   **Info Popover (on tap):**
            *   `Algo address` = id
            *   `Sent` = either `<pending>` or timestamp
        *   **Text:** Black, 17pt.
    *   **Received Bubble (Left Aligned):**
        *   **Container:** View (Max-Width: 75%, Margin-Bottom: 14px, Relative positioning)
        *   **Main Bubble:** View (Padding: 10px, Background: `#fff9c4`, Rounded: 18px, Border: 1.5px Darker Yellow)
        *   **Tail:** Two separate circles (Medium and Small) positioned at the bottom left, descending.
        *   **Info Button:** Small icon button (e.g., `info_icon.svg`) anchored near the bubble.
        *   **Info Popover (on tap):**
            *   `Algo address` = id
            *   `Cipher` = cipher suite
            *   `Timestamp` = timestamp
        *   **Text:** Black, 17pt.
3.  **Input Toolbar (Sticky Bottom)**
    *   **Container:** View (Row, Align: Center, Padding: 8px, Background: `#F9F9F9`, Border-Top: 0.5px)
    *   **Input Field:** View (Flex: 1, Height: 36px, Rounded: 18px, Border: 1px `#C6C6C8`, Background: White, Padding-Left: 12px)
    *   **Placeholder:** "Bingle message"
    *   **Right Action:** Image (`send_icon.svg`).

---

## 4. Screen: New Message
Screen to search and select contacts for a new conversation.

### Layout Hierarchy
1.  **Header (Sticky)**
    *   **Left:** Text "Cancel" (Bingle Green)
    *   **Center:** Text "New Message" (Bold)
2.  **Recipient Input**
    *   **Container:** Row (Padding: 10px, Border-Bottom: 0.5px)
    *   **Label:** Text "To:" (Grey)
    *   **Input:** TextInput (Placeholder: "Enter name or handle")
3.  **Contact Suggestions**
    *   **Container:** ScrollView
    *   **Item:** Row (Avatar + Name + Handle)

---

## 5. Interaction Logic
*   **Navigation:** Tapping a row in "Conversation List" pushes the "Chat Screen". Conversations are indexed by the recipient's **handle**.
*   **Compose:** Tapping the `compose_icon.svg` in Conversation List pushes the "New Message" screen.
*   **Back/Cancel Button:** Pops the current screen to return to "Conversation List".
*   **Search:** Typing in the "To:" field of New Message screen triggers a debounced search across contacts. It also performs a global handle lookup via the API to find users not in the contact list.
*   **Selection:** Tapping a contact in the suggestions list adds them to the local contacts (if not already present) and navigates to the "Chat Screen" using their handle.
*   **Text Input:** The Input Toolbar should stay above the keyboard when it's active (`KeyboardAvoidingView` in React Native).
*   **Message Metadata:** Each sent and received bubble has a small info button. Tapping it opens a compact info box with metadata (`Algo address`, delivery state or timestamps, and cipher details for received messages).

## 6. API Integration
The application uses the `bingle-server-api` to interact with a Bingle server.

*   **Mock Mode:** Use `npm run mockdev` to run the app with local mock data.
*   **Live Mode:** Use `npm run dev` to connect to a server at `http://localhost:12121`.
*   **Initialization Flow:**
    *   On startup, the app calls `/local/keypairStatus`.
    *   **Blockchain Availability:** If any blockchain operation (`keypairStatus`, `generateKeypair`, `registerKeypair`, `handleLookup`) returns a `NoBlockchain` error, the app displays the `Blockchain Error Screen`.
    *   If status is `ACTIVE`, the main application is displayed.
    *   If status is `None`, the app calls `/local/generateKeypair` and displays the `Activate Screen`.
    *   If status is `UNFUNDED`, the `Activate Screen` is displayed showing the `requiredAlgo`.
    *   When the `Activate Screen` is shown, the app polls `/local/keypairStatus` every 30 seconds to detect funding.
    *   If status is `FUNDED`, a `Stage 2 activation page` (Register Handle) is displayed.
    *   The `Conversation List` screen displays the current NAT type, fetched from `/getNatType`.
*   **Handle-based Routing:** Chat screens use the recipient's handle in the URL (e.g., `/chat/alice`). This ensures the handle is available for display even if the contact is not in the local store.
*   **Client Implementation:** `src/api/client.ts` defines the `BingleClient` interface and its mock/live implementations.

### Endpoints Used (Local API)
*   `GET /local/keypairStatus`: Checks current keypair activation status.
*   `POST /local/generateKeypair`: Generates a new Algorand keypair.
*   `POST /local/registerKeypair`: Registers the current keypair with Bingle using a handle.
*   `POST /local/addContact`: Adds a contact to the local store.
*   `GET /local/getContacts`: Fetches the list of contacts.
*   `GET /local/getMessages`: Fetches the list of messages.
*   `GET /getNatType`: Fetches the current detected NAT type.
*   `POST /sendMessageToId`: Sends a message to a user by their ID.
*   `POST /sendMessageToHandle`: Sends a message to a user by their handle.
*   `GET /handleLookup`: Looks up a user's ID by their handle.

---

## 7. Screen: Blockchain Error
Displayed when the application cannot communicate with the blockchain (e.g., no internet).

### Layout Hierarchy
1.  **Icon:** Image (`wifi_off_icon.svg` or similar, Large, Grey)
2.  **Title:** "Blockchain Connection Error" (Bold, 22pt)
3.  **Message:** "Bingle requires a connection to the blockchain to verify your account. Please check your internet connection and try again." (Grey, 17pt, Center Aligned)
4.  **Action:** Activity Indicator (Small) + Text "Retrying connection..."

### Interaction Logic
*   **Automatic Retry:** The screen automatically retries `getKeypairStatus` every 30 seconds.
*   **Recovery:** Once `getKeypairStatus` succeeds without a `NoBlockchain` error, the app automatically transitions back to the previous flow (Initialization or Activation).

## 8. Error Handling
The application uses `react-error-boundary` to handle both runtime and API errors.

*   **Global Error Boundary:** Wraps the entire application to catch unexpected crashes.
*   **API Errors:** Async data fetching in screens (ConversationList, ChatScreen, etc.) uses the `showBoundary` hook to trigger the error screen if a request fails.
*   **Blockchain Errors:** Specific handling for `NoBlockchain` errors. These do not trigger the global error boundary but instead navigate to the `Blockchain Error Screen` for automated recovery.
*   **Error Screen:** A dedicated UI (`ErrorScreen.tsx`) displays the error message, technical details (stack trace), and a "Try Again" button to retry the failed operation or re-initialize the app.
*   **Initialization Errors:** If the startup check for keypair status fails for reasons other than blockchain connectivity, a specific error screen is shown to the user.

## 9. React Native Tips
*   **Icons:** Use `react-native-svg` to render the provided SVG files.
*   **Lists:** Use `FlatList` for the conversation list.
*   **Bubbles:** Use `borderRadius: 18` and a "cartoon" style. Add a 1.5px border. Use `#c3e3c8` (Bingle Green) for sent messages and `#fff9c4` (Light Yellow) for received messages. The tail is formed by two separate circles (16x16 and 8x8) positioned at the bottom corner (left for received, right for sent).
*   **Blur:** Use `Expo-Blur` or `react-native-blur` for the iOS-style translucent header effect.
