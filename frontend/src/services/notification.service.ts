import { Injectable } from '@angular/core';
import { getMessaging, getToken, onMessage } from 'firebase/messaging';
import { VAPID_KEY } from '../environments/environment';

@Injectable({
    providedIn: 'root'
})
export class NotificationService {

    private messaging = getMessaging();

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

        onMessage(this.messaging, payload => {
            console.log('Foreground message:', payload);
        });
    }
}