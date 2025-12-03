import { P2PMessage } from '../types';

/**
 * A simulated P2P service using BroadcastChannel for local multiplayer communication.
 * This allows different browser tabs/windows on the same machine to communicate in real-time.
 */
export class P2PService {
    private channel: BroadcastChannel | null = null;
    private listeners: Set<(message: P2PMessage) => void> = new Set();
    public readonly clientId: string = `player_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    constructor(campaignId: string) {
        try {
            this.channel = new BroadcastChannel(`rpg-campaign-${campaignId}`);
            this.channel.onmessage = (event) => {
                this.handleMessage(event.data);
            };
            this.channel.onmessageerror = (event) => {
                console.error("BroadcastChannel message error:", event);
            };
        } catch (e) {
            console.error("BroadcastChannel not supported or failed to initialize.", e);
            alert("Your browser does not support the technology required for online play (BroadcastChannel API). Please try a modern browser like Chrome, Firefox, or Edge.");
        }
    }

    private handleMessage(data: any) {
        const message = data as P2PMessage;
        this.listeners.forEach(listener => listener(message));
    }

    sendMessage(message: P2PMessage) {
        if (!this.channel) {
            console.error("Cannot send message, channel is not available.");
            return;
        }
        this.channel.postMessage(message);
    }

    onMessage(callback: (message: P2PMessage) => void): () => void {
        this.listeners.add(callback);
        // Return a function to unsubscribe
        return () => {
            this.listeners.delete(callback);
        };
    }

    close() {
        this.channel?.close();
        this.listeners.clear();
        this.channel = null;
    }
}
