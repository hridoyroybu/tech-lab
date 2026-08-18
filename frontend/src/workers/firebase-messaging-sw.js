

/* Firebase Cloud Messaging Service Worker */

// Import Firebase scripts
importScripts('https://www.gstatic.com/firebasejs/12.0.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/12.0.0/firebase-messaging-compat.js');

// Initialize Firebase
firebase.initializeApp({
    apiKey: "AIzaSyDj6xqTZkJ-197lhRN8b8XYpjb5521fkVQ",
    authDomain: "tech-lab-318e7.firebaseapp.com",
    projectId: "tech-lab-318e7",
    storageBucket: "tech-lab-318e7.firebasestorage.app",
    messagingSenderId: "688343694953",
    appId: "1:688343694953:web:bc9c8a5118d8f06f156cf8",
});

// Initialize Firebase Messaging
const messaging = firebase.messaging();

// Handle background messages
messaging.onBackgroundMessage((payload) => {

    console.log(
        '[firebase-messaging-sw.js] Background message received:',
        payload
    );

    const notificationTitle = payload.notification?.title || 'New Notification';

    const notificationOptions = {
        body: payload.notification?.body || '',
        icon: '/assets/icon.png',
        badge: '/assets/badge.png',
        data: payload.data
    };

    self.registration.showNotification(
        notificationTitle,
        notificationOptions
    );
});


// Handle notification click
self.addEventListener('notificationclick', (event) => {

    event.notification.close();

    event.waitUntil(
        clients.openWindow('/')
    );

});