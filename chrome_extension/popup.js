// DataVoid Detector - Popup Script v2.2 (with ChatGPT Integration)

// Tab switching
function switchTab(tabName) {
  // Update tab buttons
  document.querySelectorAll('.tab').forEach(tab => {
    tab.classList.remove('active');
  });
  event.target.classList.add('active');
  
  // Update tab content
  document.querySelectorAll('.tab-content').forEach(content => {
    content.classList.remove('active');
  });
  document.getElementById(tabName + 'Tab').classList.add('active');
  
  // Load ChatGPT data when switching to that tab
  if (tabName === 'chatgpt') {
    loadChatGPTData();
  }
}

// Make switchTab globally available
window.switchTab = switchTab;

// Check status
function checkStatus() {
  const statusEl = document.getElementById('apiStatus');
  
  // Check if API keys are configured
  chrome.storage.local.get(['apiKeys'], (result) => {
    const apiKeys = result.apiKeys || {};
    const hasSerpKey = apiKeys.serpApi && apiKeys.serpApi.length > 0;
    const hasOpenAIKey = apiKeys.openAI && apiKeys.openAI.length > 0;
    
    if (hasSerpKey && hasOpenAIKey) {
      statusEl.innerHTML = `
        <div class="api-dot api-online"></div>
        <span>✓ Ready (Serverless Mode)</span>
      `;
    } else if (hasSerpKey || hasOpenAIKey) {
      statusEl.innerHTML = `
        <div class="api-dot api-warning"></div>
        <span>⚠️ Some API keys missing - Check Settings</span>
      `;
    } else {
      // Check if default keys are in background script
      statusEl.innerHTML = `
        <div class="api-dot api-online"></div>
        <span>✓ Ready (Using Default Keys)</span>
      `;
    }
  });
}

// Load last analysis from storage
function loadLastAnalysis() {
  chrome.storage.local.get(['lastAnalysis'], (result) => {
    const container = document.getElementById('lastAnalysis');
    
    if (result.lastAnalysis) {
      const data = result.lastAnalysis;
      const category = data.result.category;
      const categoryNum = category.replace(/[^0-9]/g, ''); // Extract number
      const categoryClass = `category-${categoryNum}`;
      
      // Get category info
      const categoryInfo = {
        'Category 1': { label: 'Information can be trusted', emoji: '✅' },
        'Category 2': { label: 'Verification recommended', emoji: '⚠️' },
        'Category 3': { label: 'Information cannot be trusted', emoji: '🚨' }
      };
      
      const info = categoryInfo[category] || categoryInfo['Category 2'];
      
      // Format timestamp
      const timestamp = new Date(data.timestamp);
      const timeAgo = getTimeAgo(timestamp);
      
      container.innerHTML = `
        <div class="status">
          <div class="status-item">
            <div class="status-icon">🔍</div>
            <div class="status-text">
              <div class="status-label">Last Query</div>
              <div class="status-value">"${data.query}"</div>
            </div>
          </div>
          <div class="status-item">
            <div class="status-icon">${info.emoji}</div>
            <div class="status-text">
              <div class="status-label">Classification</div>
              <div class="status-value">
                <span class="category-badge ${categoryClass}">
                  ${category}
                </span>
                <div style="font-size: 11px; color: #666; margin-top: 4px;">${info.label}</div>
              </div>
            </div>
          </div>
          <div class="status-item">
            <div class="status-icon">✨</div>
            <div class="status-text">
              <div class="status-label">Confidence</div>
              <div class="status-value">${Math.round(data.result.confidence * 100)}%</div>
            </div>
          </div>
          ${data.result.features ? `
            <div class="status-item">
              <div class="status-icon">📊</div>
              <div class="status-text">
                <div class="status-label">Key Metrics</div>
                <div style="font-size: 11px; color: #666; margin-top: 4px;">
                  Credibility Gap: ${data.result.features.credibility_gap.toFixed(0)}% • 
                  Source Quality: ${data.result.features.source_quality.toFixed(0)}% • 
                  Diversity: ${data.result.features.mean_diversity.toFixed(0)}%
                </div>
              </div>
            </div>
          ` : ''}
          <div style="font-size: 10px; color: #999; margin-top: 8px; text-align: center;">
            Analyzed ${timeAgo}
          </div>
        </div>
      `;
    } else {
      container.innerHTML = `
        <div class="no-data">
          <div class="no-data-icon">🔍</div>
          <p>No recent analysis</p>
          <p style="font-size: 12px;">Perform a Google search to see results</p>
        </div>
      `;
    }
  });
}

// Get time ago string
function getTimeAgo(date) {
  const seconds = Math.floor((new Date() - date) / 1000);
  
  if (seconds < 60) return 'just now';
  
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes > 1 ? 's' : ''} ago`;
  
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  
  const days = Math.floor(hours / 24);
  return `${days} day${days > 1 ? 's' : ''} ago`;
}

// ============================================================================
// CHATGPT DATA HANDLING
// ============================================================================

// Load ChatGPT search data
function loadChatGPTData() {
  chrome.storage.local.get(['chatgptSearchData'], (result) => {
    const statusEl = document.getElementById('chatgptStatus');
    const contentEl = document.getElementById('chatgptContent');
    
    if (result.chatgptSearchData && result.chatgptSearchData.queries && result.chatgptSearchData.queries.length > 0) {
      const data = result.chatgptSearchData;
      const timeAgo = getTimeAgo(new Date(data.timestamp));
      
      // Update status
      statusEl.innerHTML = `
        <div class="api-dot api-online"></div>
        <span>✓ ${data.queries.length} search quer${data.queries.length > 1 ? 'ies' : 'y'} captured (${timeAgo})</span>
      `;
      
      // Build content
      let html = '<div class="chatgpt-sources">';
      
      // Show each query with its sources
      data.queries.forEach((query, index) => {
        const sources = filterChatGPTUrls(query.safeUrls || []);
        
        html += `
          <div class="chatgpt-query-card">
            <div class="chatgpt-query-header">
              <span class="chatgpt-query-icon">💬</span>
              <span class="chatgpt-query-text" title="${escapeHtml(query.query)}">${escapeHtml(truncateText(query.query, 50))}</span>
              <span class="chatgpt-source-count">${sources.length} sources</span>
            </div>
            ${sources.length > 0 ? `
              <div class="chatgpt-sources-list">
                ${sources.slice(0, 10).map(url => createChatGPTSourceItem(url)).join('')}
                ${sources.length > 10 ? `<div class="chatgpt-no-search">+ ${sources.length - 10} more sources</div>` : ''}
              </div>
            ` : `
              <div class="chatgpt-no-search">No sources captured for this query</div>
            `}
          </div>
        `;
      });
      
      html += '</div>';
      contentEl.innerHTML = html;
      
    } else {
      // No data
      statusEl.innerHTML = `
        <div class="api-dot api-offline"></div>
        <span>No ChatGPT data captured</span>
      `;
      
      contentEl.innerHTML = `
        <div class="no-data">
          <div class="no-data-icon">💬</div>
          <p>No ChatGPT search data</p>
          <p style="font-size: 12px;">Open ChatGPT and ask a question that triggers web search</p>
        </div>
      `;
    }
  });
}

// Create a ChatGPT source item HTML
function createChatGPTSourceItem(url) {
  let domain = '';
  try {
    const urlObj = new URL(url);
    domain = urlObj.hostname.replace('www.', '');
  } catch (e) {
    domain = url.substring(0, 30);
  }
  
  const faviconUrl = `https://www.google.com/s2/favicons?sz=16&domain=${domain}`;
  
  return `
    <div class="chatgpt-source-item">
      <img class="chatgpt-source-favicon" src="${faviconUrl}" alt="" onerror="this.style.display='none'">
      <a class="chatgpt-source-domain" href="${escapeHtml(url)}" target="_blank" rel="noopener" title="${escapeHtml(url)}">${escapeHtml(domain)}</a>
      <a class="chatgpt-source-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">↗</a>
    </div>
  `;
}

// Filter ChatGPT URLs (remove images and deduplicate)
function filterChatGPTUrls(urls) {
  const imageExtensions = ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.svg', '.ico', '.bmp'];
  const seen = new Set();
  const filtered = [];
  
  for (const url of urls) {
    const lowerUrl = url.toLowerCase();
    const isImage = imageExtensions.some(ext => lowerUrl.includes(ext));
    if (isImage) continue;
    
    let cleanUrl = url;
    try {
      const urlObj = new URL(url);
      urlObj.searchParams.delete('utm_source');
      cleanUrl = urlObj.toString();
    } catch (e) {
      // Keep original
    }
    
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    
    filtered.push(url);
  }
  
  return filtered;
}

// Truncate text
function truncateText(text, maxLength) {
  if (text.length <= maxLength) return text;
  return text.substring(0, maxLength) + '...';
}

// Escape HTML
function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// Load saved API keys
function loadApiKeys() {
  chrome.storage.local.get(['apiKeys'], (result) => {
    if (result.apiKeys) {
      if (result.apiKeys.serpApi) {
        document.getElementById('serpApiKey').value = result.apiKeys.serpApi;
      }
      if (result.apiKeys.openAI) {
        document.getElementById('openaiApiKey').value = result.apiKeys.openAI;
      }
    }
  });
}

// Save API keys
function saveApiKeys() {
  const serpApiKey = document.getElementById('serpApiKey').value.trim();
  const openaiApiKey = document.getElementById('openaiApiKey').value.trim();
  
  const apiKeys = {
    serpApi: serpApiKey,
    openAI: openaiApiKey
  };
  
  // Save to storage
  chrome.storage.local.set({ apiKeys: apiKeys }, () => {
    console.log('✓ API keys saved');
    
    // Show success message
    const statusEl = document.getElementById('saveStatus');
    statusEl.classList.add('show');
    setTimeout(() => {
      statusEl.classList.remove('show');
    }, 3000);
    
    // Update background script
    chrome.runtime.sendMessage({
      action: 'updateApiKeys',
      apiKeys: apiKeys
    }, (response) => {
      if (response && response.success) {
        console.log('✓ Background script updated');
        checkStatus();
      }
    });
  });
}

// Initialize
document.addEventListener('DOMContentLoaded', () => {
  checkStatus();
  loadLastAnalysis();
  loadApiKeys();
  loadChatGPTData();
  
  // Refresh data every 5 seconds
  setInterval(loadLastAnalysis, 5000);
  setInterval(loadChatGPTData, 5000);
  
  // Check current tab and auto-switch to ChatGPT tab if on ChatGPT
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    if (tabs[0] && tabs[0].url) {
      const url = tabs[0].url;
      if (url.includes('chatgpt.com') || url.includes('chat.openai.com')) {
        // Auto-switch to ChatGPT tab
        document.querySelectorAll('.tab').forEach(tab => tab.classList.remove('active'));
        document.querySelectorAll('.tab-content').forEach(content => content.classList.remove('active'));
        document.querySelector('.tab:nth-child(2)').classList.add('active');
        document.getElementById('chatgptTab').classList.add('active');
        loadChatGPTData();
      }
    }
  });
  
  // Save button handler
  document.getElementById('saveKeys').addEventListener('click', saveApiKeys);
  
  // Allow Enter key to save in input fields
  document.getElementById('serpApiKey').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') saveApiKeys();
  });
  document.getElementById('openaiApiKey').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') saveApiKeys();
  });
});
