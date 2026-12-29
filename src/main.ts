import '@fontsource-variable/geist';
import '@fontsource-variable/geist-mono';
import { mount } from 'svelte';
import './ui/page.css';
import './ui/style.css';
import App from './ui/App.svelte';

export default mount(App, { target: document.getElementById('app')! });
