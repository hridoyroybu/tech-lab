import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app.component';
import { appConfig } from './app.config';
import { initializeApp } from 'firebase/app';
import { firebaseConfig } from './environments/environment';

bootstrapApplication(AppComponent, appConfig).catch(console.error);

initializeApp(firebaseConfig);