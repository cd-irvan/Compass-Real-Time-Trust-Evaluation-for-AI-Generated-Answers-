// DataVoid Detector - Google Search Content Script v3.0
// Apple-inspired minimalist design matching ChatGPT UI

console.log('DataVoid Detector v3: Content script loaded');

// Category configuration - Binary classification system
const CATEGORIES = {
  'Well Documented': { 
    title: 'Trustworthy',
    subtitle: 'Information is well documented',
    icon: '✓',
    bgClass: 'trust-high'
  },
  'Needs Verification': { 
    title: 'Needs Verification',
    subtitle: 'Verify before trusting',
    icon: '⚠',
    bgClass: 'trust-medium'
  },
  // Fallback for any legacy/error states
  'Category 1': { 
    title: 'Trustworthy',
    subtitle: 'Information is well documented',
    icon: '✓',
    bgClass: 'trust-high'
  },
  'Category 2': { 
    title: 'Needs Verification',
    subtitle: 'Verify before trusting',
    icon: '⚠',
    bgClass: 'trust-medium'
  },
  'Category 3': { 
    title: 'Needs Verification',
    subtitle: 'Verify before trusting',
    icon: '⚠',
    bgClass: 'trust-medium'
  }
};

// Extract the search query from Google
function getSearchQuery() {
  const urlParams = new URLSearchParams(window.location.search);
  return urlParams.get('q') || '';
}

// Show loading indicator
function showLoadingIndicator() {
  removeIndicator();

  const indicator = document.createElement('div');
  indicator.id = 'datavoid-indicator';
  indicator.className = 'dv-card';
  
  indicator.innerHTML = `
    <div class="dv-loading">
      <div class="dv-spinner"></div>
      <span>Analyzing search results...</span>
    </div>
  `;
  
  insertIndicator(indicator);
}

// Show error indicator
function showErrorIndicator(error) {
  removeIndicator();

  const indicator = document.createElement('div');
  indicator.id = 'datavoid-indicator';
  indicator.className = 'dv-card';
  
  let errorMessage = 'Analysis unavailable';
  
  if (error.includes('API key') || error.includes('SerpAPI') || error.includes('OpenAI')) {
    errorMessage = 'Configure API keys in extension settings';
  }
  
  indicator.innerHTML = `
    <div class="dv-verdict trust-medium">
      <div class="dv-verdict-icon">!</div>
      <div class="dv-verdict-text">
        <div class="dv-verdict-title">Setup Required</div>
        <div class="dv-verdict-subtitle">${errorMessage}</div>
      </div>
    </div>
  `;
  
  insertIndicator(indicator);
}

// Create result indicator
function createIndicator(result) {
  removeIndicator();

  const category = result.category;
  const config = CATEGORIES[category] || CATEGORIES['Category 2'];
  const query = result.query || getSearchQuery();
  
  const indicator = document.createElement('div');
  indicator.id = 'datavoid-indicator';
  indicator.className = 'dv-card';
  
  // Build source summary
  let sourceSummary = '';
  if (result.features) {
    const parts = [];
    if (result.features.has_authoritative_sources) {
      parts.push('<span class="dv-stat good">Has trusted sources</span>');
    }
    if (result.features.has_low_quality_sources) {
      parts.push('<span class="dv-stat caution">Some questionable sources</span>');
    }
    if (parts.length > 0) {
      sourceSummary = `<div class="dv-source-summary">${parts.join('<span class="dv-divider">·</span>')}</div>`;
    }
  }
  
  indicator.innerHTML = `
    <div class="dv-header">
      <div class="dv-title">Source Check</div>
      <button class="dv-close" title="Dismiss">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 6L6 18M6 6l12 12"/>
        </svg>
      </button>
    </div>
    <div class="dv-body">
      <div class="dv-verdict ${config.bgClass}">
        <div class="dv-verdict-icon">${config.icon}</div>
        <div class="dv-verdict-text">
          <div class="dv-verdict-title">${config.title}</div>
          <div class="dv-verdict-subtitle">${config.subtitle}</div>
        </div>
      </div>
      <div class="dv-query">"${escapeHtml(query.substring(0, 80))}${query.length > 80 ? '...' : ''}"</div>
      ${sourceSummary}
    </div>
  `;
  
  // Add close button handler
  indicator.querySelector('.dv-close').onclick = removeIndicator;
  
  insertIndicator(indicator);
}

// Helper to escape HTML
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Remove existing indicator
function removeIndicator() {
  const existing = document.getElementById('datavoid-indicator');
  if (existing) existing.remove();
}

// Insert indicator at top of search results
function insertIndicator(indicator) {
  const searchContainer = document.querySelector('#search') || document.querySelector('#main') || document.querySelector('#center_col');
  if (searchContainer) {
    searchContainer.insertBefore(indicator, searchContainer.firstChild);
  }
}

// Analyze the search using background script
async function analyzeSERP() {
  const query = getSearchQuery();
  if (!query) {
    console.log('No query found');
    return null;
  }

  console.log('🔍 Analyzing query:', query);
  showLoadingIndicator();

  try {
    const response = await chrome.runtime.sendMessage({
      action: 'analyze',
      query: query
    });

    if (response.success) {
      console.log('✅ Analysis complete:', response.data);
      return response.data;
    } else {
      throw new Error(response.error || 'Unknown error');
    }
  } catch (error) {
    console.error('❌ Error analyzing SERP:', error);
    showErrorIndicator(error.message || error.toString());
    return null;
  }
}

// Main execution
async function init() {
  const query = getSearchQuery();
  if (!query) return;
  
  console.log('DataVoid Detector v3: Analyzing search...');
  
  const result = await analyzeSERP();
  
  if (result) {
    createIndicator(result);
    
    // Store in chrome storage for popup
    if (chrome.storage) {
      chrome.storage.local.set({
        lastAnalysis: {
          query: query,
          result: result,
          timestamp: Date.now()
        }
      });
    }
  }
}

// Run on page load
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init);
} else {
  init();
}

// Re-run on search updates (for instant search)
let lastQuery = getSearchQuery();
setInterval(() => {
  const currentQuery = getSearchQuery();
  if (currentQuery && currentQuery !== lastQuery) {
    lastQuery = currentQuery;
    init();
  }
}, 1000);
