export interface Message {
  id: string;
  text: string;
  sender: 'me' | 'other';
  timestamp: string;
}

export interface Conversation {
  id: string;
  name: string;
  lastMessage: string;
  timestamp: string;
  avatar: string;
  messages: Message[];
}

export const MOCK_CONVERSATIONS: Conversation[] = [
  {
    id: '1',
    name: 'Alice',
    lastMessage: 'Sounds good! See you then.',
    timestamp: '10:42 AM',
    avatar: 'https://i.pravatar.cc/150?u=alice',
    messages: [
      {
        id: '1-1',
        text: 'Hey Alice, are we still meeting today?',
        sender: 'me',
        timestamp: '10:30 AM',
      },
      {
        id: '1-2',
        text: 'Yes, definitely!',
        sender: 'other',
        timestamp: '10:35 AM',
      },
      {
        id: '1-3',
        text: 'Great, see you at 5.',
        sender: 'me',
        timestamp: '10:40 AM',
      },
      {
        id: '1-4',
        text: 'Sounds good! See you then.',
        sender: 'other',
        timestamp: '10:42 AM',
      },
    ],
  },
  {
    id: '2',
    name: 'Bob',
    lastMessage: 'Did you see the new feature?',
    timestamp: 'Yesterday',
    avatar: 'https://i.pravatar.cc/150?u=bob',
    messages: [
      {
        id: '2-1',
        text: 'Did you see the new feature?',
        sender: 'other',
        timestamp: 'Yesterday',
      },
    ],
  },
  {
    id: '3',
    name: 'Charlie',
    lastMessage: 'The design looks great!',
    timestamp: 'Monday',
    avatar: 'https://i.pravatar.cc/150?u=charlie',
    messages: [
      {
        id: '3-1',
        text: 'The design looks great!',
        sender: 'other',
        timestamp: 'Monday',
      },
    ],
  },
  {
    id: '4',
    name: 'Design Team',
    lastMessage: 'Meeting moved to 3pm.',
    timestamp: 'Monday',
    avatar: 'https://i.pravatar.cc/150?u=design',
    messages: [
      {
        id: '4-1',
        text: 'Meeting moved to 3pm.',
        sender: 'other',
        timestamp: 'Monday',
      },
    ],
  },
];
