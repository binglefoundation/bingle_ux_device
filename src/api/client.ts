export type KeypairStatus = 'ACTIVE' | 'None' | 'UNFUNDED' | 'FUNDED';

export interface Contact {
  id: string;
  name: string;
  handle: string;
  avatarUrl?: string;
}

export interface Message {
  id: string;
  text: string;
  sender: 'me' | string;
  timestamp: string;
}

export interface BingleClient {
  getKeypairStatus(): Promise<{ status: KeypairStatus; requiredAlgo?: number }>;
  generateKeypair(): Promise<void>;
  registerKeypair(handle: string): Promise<void>;
  getNatType(): Promise<string>;
  getContacts(): Promise<Contact[]>;
  addContact(contact: Omit<Contact, 'id'>): Promise<Contact>;
  getMessages(handle: string): Promise<Message[]>;
  sendMessageToHandle(handle: string, text: string): Promise<void>;
  handleLookup(handle: string): Promise<{ id: string } | null>;
}

class MockBingleClient implements BingleClient {
  private status: KeypairStatus = 'ACTIVE';
  private contacts: Contact[] = [
    { id: '1', name: 'Alice', handle: 'alice' },
    { id: '2', name: 'Bob', handle: 'bob' },
    { id: '3', name: 'Charlie', handle: 'charlie' },
  ];
  private messages: Record<string, Message[]> = {
    'alice': [
      { id: 'm1', text: 'Hey Alice!', sender: 'me', timestamp: '10:00 AM' },
      { id: 'm2', text: 'Hi! How are you?', sender: 'alice', timestamp: '10:01 AM' },
    ],
  };

  async getKeypairStatus() {
    // Simulate a short delay to feel more "real"
    await new Promise(resolve => setTimeout(resolve, 500));
    return { status: this.status, requiredAlgo: 0.1 };
  }

  async generateKeypair() {
    await new Promise(resolve => setTimeout(resolve, 1000));
    this.status = 'UNFUNDED';
    // Automatically move to FUNDED after 5 seconds to simulate funding
    setTimeout(() => {
      this.status = 'FUNDED';
    }, 5000);
  }

  async registerKeypair(handle: string) {
    await new Promise(resolve => setTimeout(resolve, 1000));
    this.status = 'ACTIVE';
  }

  async getNatType() {
    return 'Open';
  }

  async getContacts() {
    return this.contacts;
  }

  async addContact(contact: Omit<Contact, 'id'>) {
    const newContact = { ...contact, id: Math.random().toString(36).substr(2, 9) };
    this.contacts.push(newContact);
    return newContact;
  }

  async getMessages(handle: string) {
    return this.messages[handle] || [];
  }

  async sendMessageToHandle(handle: string, text: string) {
    if (!this.messages[handle]) {
      this.messages[handle] = [];
    }
    this.messages[handle].push({
      id: Math.random().toString(36).substr(2, 9),
      text,
      sender: 'me',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    });
  }

  async handleLookup(handle: string) {
    // Simulate finding a remote user
    if (handle.toLowerCase() === 'david') {
      return { id: 'remote-david' };
    }
    return null;
  }
}

export const client: BingleClient = new MockBingleClient();
