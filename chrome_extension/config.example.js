// DataVoid Detector - Configuration File
// Copy this file to config.js and add your API keys

const CONFIG = {
  // SerpAPI Configuration
  SERP_API_KEY: 'YOUR_SERPAPI_KEY_HERE',  // Get from https://serpapi.com/
  SERP_API_URL: 'https://serpapi.com/search.json',
  
  // OpenAI Configuration
  OPENAI_API_KEY: 'YOUR_OPENAI_API_KEY_HERE',  // Get from https://platform.openai.com/
  OPENAI_API_URL: 'https://api.openai.com/v1/chat/completions',
  OPENAI_MODEL: 'gpt-4o-mini',  // or 'gpt-3.5-turbo' for lower cost
  
  // Backend API Configuration
  BACKEND_API_URL: 'http://localhost:5002',
  
  // Feature Calculation Settings
  MAX_RESULTS_TO_ANALYZE: 10,
  DEFAULT_TIMEOUT: 30000  // 30 seconds
};

// Export for use in other files
if (typeof module !== 'undefined' && module.exports) {
  module.exports = CONFIG;
}

