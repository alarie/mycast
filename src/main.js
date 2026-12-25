import { mount } from 'svelte';
import './app.css';
import App from './App.svelte';
import { startUpdates } from './lib/updates.js';

mount(App, { target: document.getElementById('app') });
startUpdates();
