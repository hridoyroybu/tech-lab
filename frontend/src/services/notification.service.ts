import { Injectable } from '@angular/core';
import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import { VAPID_KEY } from '../environments/environment';
import { MessagePopupsService, toPopupText } from '../shared/components/message-popups/message-popups.service';

@Injectable({
    providedIn: 'root'
})
export class NotificationService {

    private messaging = getMessaging();
    private listening = false;

    constructor(private popups: MessagePopupsService) { }

    async requestPermission() {

        const permission = await Notification.requestPermission();

        if (permission === 'granted') {

            const token = await getToken(this.messaging, {
                vapidKey: VAPID_KEY.key
            });

            console.log('FCM Token:', token);
        }
    }


    listenForegroundMessages() {
        // The Dev Guide page calls this each time it opens. Listening twice
        // would show every message twice, so only the first call subscribes.
        if (this.listening) return;
        this.listening = true;

        onMessage(this.messaging, payload => this.popups.show(toPopupText(payload)));
    }
}
