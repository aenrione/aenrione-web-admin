import './styles/main.css';
import { dashboard } from './components/dashboard.js';
import { repoView }  from './components/repo.js';
import { chatSidebar } from './components/chatSidebar.js';

// Import Alpine first so window.Alpine is set before alpine:init fires
import Alpine from 'alpinejs';
window.Alpine = Alpine;

// Register components before start()
Alpine.data('dashboard',   dashboard);
Alpine.data('repoView',    repoView);
Alpine.data('chatSidebar', chatSidebar);

Alpine.start();
