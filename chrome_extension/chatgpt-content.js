// DataVoid Detector - ChatGPT Content Script v2.1
// Receives conversation data from chatgpt-injector.js via postMessage
// Includes source analysis, trust prediction, and hallucination detection!

console.log('DataVoid: Content script loaded (v2.1 with Trust Prediction + Hallucination Detection)');

// State
let currentConversationId = null;
let capturedData = null;
let currentPrediction = null;
let currentHallucinationResult = null;
let analyzedQueries = new Set(); // Track queries already analyzed for hallucination

// ============================================================================
// CONVERSATION ID FROM URL
// ============================================================================

function getConversationIdFromUrl() {
  const match = window.location.href.match(/chatgpt\.com\/c\/([a-f0-9-]+)/i) ||
                window.location.href.match(/chat\.openai\.com\/c\/([a-f0-9-]+)/i);
  return match ? match[1] : null;
}

// ============================================================================
// MESSAGE LISTENER - Receive data from injector
// ============================================================================

window.addEventListener('message', (event) => {
  // Only accept messages from same window
  if (event.source !== window) return;
  
  // Check if this is our message
  if (event.data && event.data.type === 'DATAVOID_CONVERSATION_DATA') {
    console.log('DataVoid: Received conversation data from injector');
    console.log('DataVoid: Conversation ID:', event.data.conversationId);
    
    capturedData = {
      conversationId: event.data.conversationId,
      data: event.data.data,
      timestamp: Date.now()
    };
    
    // Process the data
    processConversationData(event.data.conversationId, event.data.data);
  }
});

// ============================================================================
// PROCESS CONVERSATION DATA
// ============================================================================

function processConversationData(conversationId, data) {
  currentConversationId = conversationId;
  
  console.log('DataVoid: Processing conversation:', conversationId);
  
  // Remove refresh prompt if shown
  document.getElementById('datavoid-refresh-prompt')?.remove();
  
  // Extract queries with search
  const queriesWithSearch = extractSearchQueries(data);
  
  console.log('DataVoid: Found', queriesWithSearch.length, 'queries with search sources');
  
  if (queriesWithSearch.length > 0) {
    // Show the most recent query's sources
    const latestQuery = queriesWithSearch[queriesWithSearch.length - 1];
    displaySourcesPanel(latestQuery);
    
    // Store for popup
    storeSearchData(queriesWithSearch);
  } else {
    console.log('DataVoid: No search queries found in this conversation');
    showNoSearchNotification();
  }
}

/**
 * Extract queries that have safe_urls (used search)
 */
function extractSearchQueries(data) {
  const queries = [];
  const messageMap = data.mapping || {};
  
  for (const [messageId, node] of Object.entries(messageMap)) {
    const message = node.message;
    if (!message || message.author?.role !== 'user') continue;
    
    // Get user query text
    const queryText = extractMessageText(message);
    if (!queryText) continue;
    
    // Find safe_urls in children (assistant responses)
    const safeUrls = findSafeUrlsInChildren(messageMap, node.children || []);
    
    if (safeUrls.length > 0) {
      queries.push({
        messageId: messageId,
        query: queryText,
        timestamp: message.create_time || 0,
        safeUrls: safeUrls
      });
    }
  }
  
  // Sort by timestamp
  queries.sort((a, b) => a.timestamp - b.timestamp);
  return queries;
}

/**
 * Find ALL urls in child messages recursively
 * Collects from: safe_urls, search_result_groups, content_references
 */
function findSafeUrlsInChildren(messageMap, childIds) {
  let urls = [];
  
  for (const childId of childIds) {
    const childNode = messageMap[childId];
    if (!childNode) continue;
    
    const metadata = childNode.message?.metadata || {};
    
    // Collect from safe_urls
    if (metadata.safe_urls && Array.isArray(metadata.safe_urls)) {
      urls = [...urls, ...metadata.safe_urls];
    }
    
    // Collect from search_result_groups
    if (metadata.search_result_groups && Array.isArray(metadata.search_result_groups)) {
      for (const group of metadata.search_result_groups) {
        if (group.entries && Array.isArray(group.entries)) {
          for (const entry of group.entries) {
            if (entry.url) urls.push(entry.url);
          }
        }
      }
    }
    
    // Collect from content_references
    if (metadata.content_references && Array.isArray(metadata.content_references)) {
      for (const ref of metadata.content_references) {
        if (ref.safe_urls && Array.isArray(ref.safe_urls)) {
          urls = [...urls, ...ref.safe_urls];
        }
        if (ref.url) urls.push(ref.url);
      }
    }
    
    // Check children recursively
    if (childNode.children && childNode.children.length > 0) {
      urls = [...urls, ...findSafeUrlsInChildren(messageMap, childNode.children)];
    }
  }
  
  // Deduplicate
  return [...new Set(urls)];
}

/**
 * Extract text from message
 */
function extractMessageText(message) {
  if (message.content?.parts) {
    return message.content.parts.join(' ').trim();
  }
  if (message.content?.text) {
    return message.content.text.trim();
  }
  return null;
}

// ============================================================================
// HALLUCINATION DETECTION
// ============================================================================

/**
 * Detect hallucination risk for a given query
 * Sends query 3 times to gpt-4o-search-preview and compares embeddings
 */
async function detectHallucinationRisk(query) {
  // Skip if already analyzed
  if (analyzedQueries.has(query)) {
    console.log('DataVoid: Query already analyzed for hallucination:', query);
    return null;
  }
  
  console.log('DataVoid: Starting hallucination detection for query:', query);
  
  try {
    const response = await chrome.runtime.sendMessage({
      action: 'detectHallucination',
      query: query
    });
    
    if (response && response.success) {
      console.log('DataVoid: Hallucination detection result:', response);
      analyzedQueries.add(query);
      currentHallucinationResult = response;
      return response;
    } else {
      console.error('DataVoid: Hallucination detection failed:', response?.error);
      return null;
    }
  } catch (error) {
    console.error('DataVoid: Error in hallucination detection:', error);
    return null;
  }
}

/**
 * Update panel with hallucination result - always shows regardless of risk level
 * Positioned just below the trustworthiness verdict
 */
function updatePanelWithHallucination(hallucinationResult) {
  const panel = document.getElementById('datavoid-chatgpt-panel');
  if (!panel || !hallucinationResult) return;
  
  console.log('DataVoid: Updating panel with hallucination result');
  
  // Remove existing hallucination section if present
  const existingSection = panel.querySelector('.datavoid-hallucination-section');
  if (existingSection) existingSection.remove();
  
  // Remove loading indicator if present
  const loadingEl = panel.querySelector('.datavoid-hallucination-loading');
  if (loadingEl) loadingEl.remove();
  
  const avgSim = hallucinationResult.averageSimilarity;
  
  // Determine risk level styling
  // >90% = Low risk, 50-90% = Potential hallucination, <50% = High risk
  let riskClass, riskIcon, riskTitle;
  
  if (avgSim >= 0.9) {
    riskClass = 'halluc-low';
    riskIcon = '✓';
    riskTitle = 'Low Hallucination Risk';
  } else if (avgSim >= 0.5) {
    riskClass = 'halluc-medium';
    riskIcon = '~';
    riskTitle = 'Potential Hallucination';
  } else {
    riskClass = 'halluc-high';
    riskIcon = '!';
    riskTitle = 'High Hallucination Risk';
  }
  
  const hallucinationHtml = `
    <div class="datavoid-hallucination-section">
      <div class="datavoid-hallucination-card ${riskClass}">
        <div class="datavoid-halluc-indicator">
          <div class="datavoid-halluc-icon">${riskIcon}</div>
          <div class="datavoid-halluc-title">${riskTitle}</div>
        </div>
      </div>
    </div>
  `;
  
  // Insert right after the verdict (trustworthiness box)
  const verdict = panel.querySelector('.datavoid-verdict');
  if (verdict) {
    verdict.insertAdjacentHTML('afterend', hallucinationHtml);
  } else {
    // Fallback: insert at beginning of body
    const body = panel.querySelector('.datavoid-body');
    if (body) {
      const loading = body.querySelector('.datavoid-loading');
      if (loading) {
        loading.insertAdjacentHTML('afterend', hallucinationHtml);
      } else {
        body.insertAdjacentHTML('afterbegin', hallucinationHtml);
      }
    }
  }
}

/**
 * Show hallucination loading state in panel
 * Positioned just below the trustworthiness verdict
 */
function showHallucinationLoading() {
  const panel = document.getElementById('datavoid-chatgpt-panel');
  if (!panel) return;
  
  // Remove existing section
  const existingSection = panel.querySelector('.datavoid-hallucination-section');
  if (existingSection) existingSection.remove();
  
  const existingLoading = panel.querySelector('.datavoid-hallucination-loading');
  if (existingLoading) return; // Already showing loading
  
  const loadingHtml = `
    <div class="datavoid-hallucination-loading">
      <div class="datavoid-halluc-loading-content">
        <div class="datavoid-spinner-small"></div>
        <span>Checking response consistency...</span>
      </div>
    </div>
  `;
  
  // Insert right after the verdict (trustworthiness box)
  const verdict = panel.querySelector('.datavoid-verdict');
  if (verdict) {
    verdict.insertAdjacentHTML('afterend', loadingHtml);
  } else {
    // Fallback: insert after loading or at beginning of body
    const body = panel.querySelector('.datavoid-body');
    if (body) {
      const mainLoading = body.querySelector('.datavoid-loading');
      if (mainLoading) {
        mainLoading.insertAdjacentHTML('afterend', loadingHtml);
      } else {
        body.insertAdjacentHTML('afterbegin', loadingHtml);
      }
    }
  }
}

// ============================================================================
// SOURCE ANALYSIS & TRUST PREDICTION
// ============================================================================

/**
 * Analyze sources and predict trust level using background script
 * This ensures consistency with how SERP queries are processed
 */
async function analyzeAndPredict(query, urls) {
  console.log('DataVoid: Requesting analysis from background script...');
  console.log('DataVoid: Query:', query);
  console.log('DataVoid: URLs:', urls.length);
  
  try {
    // Send to background script for proper analysis (including ChatGPT API calls)
    const response = await chrome.runtime.sendMessage({
      action: 'analyzeUrls',
      query: query,
      urls: urls
    });
    
    if (!response || !response.success) {
      console.error('DataVoid: Background analysis failed:', response?.error);
      // Fallback to local analysis if background fails
      return analyzeLocally(query, urls);
    }
    
    console.log('DataVoid: Received classification from background:', response.data);
    
    // Transform response to UI format
    const prediction = transformClassificationToUI(response.data, urls);
    return prediction;
    
  } catch (error) {
    console.error('DataVoid: Error communicating with background:', error);
    // Fallback to local analysis
    return analyzeLocally(query, urls);
  }
}

/**
 * Fallback local analysis when background script is unavailable
 */
function analyzeLocally(query, urls) {
  if (!window.SourceAnalyzer || !window.TrustPredictor) {
    console.warn('DataVoid: Analyzer modules not loaded');
    return null;
  }

  console.log('DataVoid: Falling back to local analysis...');
  
  // Calculate features from URLs
  const features = window.SourceAnalyzer.calculateFeatures(urls);
  console.log('DataVoid: Local features:', features);
  
  // Get trust prediction
  const prediction = window.TrustPredictor.predict(features);
  console.log('DataVoid: Local prediction:', prediction);
  
  // Get explanation
  prediction.explanations = window.TrustPredictor.explainPrediction(prediction);
  
  // Get domain analysis for UI
  prediction.domainAnalysis = window.SourceAnalyzer.analyzeDomains(urls);
  prediction.isLocalFallback = true;
  
  return prediction;
}

/**
 * Transform background classification result to UI format
 * Updated for binary classification model
 */
function transformClassificationToUI(classification, urls) {
  // Binary category display mapping
  const CATEGORY_DISPLAY = {
    // Binary classification categories
    "Well Documented": {
      short: "Trustworthy",
      label: "Information is well documented",
      color: "#4CAF50",
      icon: "✓",
      bgClass: "trust-high"
    },
    "Needs Verification": {
      short: "Needs Verification",
      label: "Verification recommended",
      color: "#FF9800",
      icon: "⚠",
      bgClass: "trust-medium"
    },
    // Legacy 3-category system fallback
    "Category 1: Information can be trusted": {
      short: "Trustworthy",
      label: "Information is well documented",
      color: "#4CAF50",
      icon: "✓",
      bgClass: "trust-high"
    },
    "Category 2: Verification of info recommended": {
      short: "Needs Verification",
      label: "Verification recommended",
      color: "#FF9800",
      icon: "⚠",
      bgClass: "trust-medium"
    },
    "Category 3: Information cannot be trusted": {
      short: "Needs Verification",
      label: "Verification recommended",
      color: "#FF9800",
      icon: "⚠",
      bgClass: "trust-medium"
    }
  };
  
  const categoryInfo = CATEGORY_DISPLAY[classification.category_full] || CATEGORY_DISPLAY["Needs Verification"];
  
  // Calculate trust score from confidence and category
  let trustScore;
  if (classification.category_full.includes("Category 1")) {
    trustScore = 65 + (classification.confidence * 35);
  } else if (classification.category_full.includes("Category 3")) {
    trustScore = 40 - (classification.confidence * 30);
  } else {
    trustScore = 40 + (classification.confidence * 25);
  }
  trustScore = Math.max(0, Math.min(100, trustScore));
  
  // Generate explanations based on features
  const explanations = [];
  const f = classification.features;
  
  if (f.has_authoritative_sources === 1) {
    explanations.push("Includes authoritative sources");
  } else {
    explanations.push("No authoritative sources found");
  }
  
  if (f.has_low_quality_sources === 1) {
    if (f.source_quality > 30) {
      explanations.push("Contains significant low-quality sources");
    } else {
      explanations.push("Contains some low-quality sources");
    }
  }
  
  if (f.credibility_gap < 40) {
    explanations.push("Sources have high credibility");
  } else if (f.credibility_gap > 55) {
    explanations.push("Sources have mixed credibility");
  }
  
  if (f.mean_diversity >= 90) {
    explanations.push("Good source diversity");
  } else if (f.mean_diversity < 60) {
    explanations.push("Limited source diversity");
  }
  
  if (f.has_relevant_results === 0) {
    explanations.push("Results may not be relevant");
  }
  
  // Get domain analysis for UI if SourceAnalyzer is available
  let domainAnalysis = [];
  if (window.SourceAnalyzer) {
    domainAnalysis = window.SourceAnalyzer.analyzeDomains(urls);
  }
  
  return {
    category: categoryInfo.short,
    category_full: classification.category_full,
    label: categoryInfo.label,
    color: categoryInfo.color,
    icon: categoryInfo.icon,
    bgClass: categoryInfo.bgClass,
    confidence: classification.confidence,
    trust_score: trustScore,
    probabilities: classification.probabilities,
    features: classification.features,
    explanations: explanations,
    domainAnalysis: domainAnalysis,
    isLocalFallback: false
  };
}

// ============================================================================
// UI - SOURCES PANEL
// ============================================================================

async function displaySourcesPanel(queryData) {
  removeSourcesPanel();
  
  // Filter URLs (remove images, dedupe)
  const urls = filterUrls(queryData.safeUrls);
  
  if (urls.length === 0) {
    console.log('DataVoid: No relevant URLs after filtering');
    return;
  }
  
  console.log('DataVoid: Displaying', urls.length, 'sources');
  
  // Create panel with loading state first
  const panel = document.createElement('div');
  panel.id = 'datavoid-chatgpt-panel';
  panel.className = 'datavoid-panel';
  
  // Clean Apple-inspired panel
  panel.innerHTML = `
    <div class="datavoid-header">
      <div class="datavoid-title">Source Check</div>
      <div class="datavoid-header-actions">
        <button class="datavoid-icon-btn datavoid-btn-refresh" title="Refresh to detect new queries">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M23 4v6h-6M1 20v-6h6M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15"/>
          </svg>
        </button>
        <button class="datavoid-icon-btn datavoid-btn-close" title="Close">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>
    </div>
    <div class="datavoid-body">
      <div class="datavoid-loading">
        <div class="datavoid-spinner"></div>
        <div class="datavoid-loading-label">Analyzing sources...</div>
      </div>
      <div class="datavoid-query">
        "${escapeHtml(queryData.query.substring(0, 60))}${queryData.query.length > 60 ? '...' : ''}"
      </div>
      <div class="datavoid-sources" id="datavoid-sources-list">
        ${urls.map((url, i) => createSourceItemHtml(url, i + 1, null)).join('')}
      </div>
      <div class="datavoid-footer">
        <span class="datavoid-hint">Refresh page to analyze new queries</span>
      </div>
    </div>
  `;
  
  // Event listeners
  panel.querySelector('.datavoid-btn-close').onclick = removeSourcesPanel;
  panel.querySelector('.datavoid-btn-refresh').onclick = () => window.location.reload();
  
  // Make draggable
  makeDraggable(panel, panel.querySelector('.datavoid-header'));
  
  document.body.appendChild(panel);
  
  // Now analyze sources asynchronously
  try {
    const prediction = await analyzeAndPredict(queryData.query, urls);
    currentPrediction = prediction;
    
    // Update panel with prediction results
    if (prediction && document.getElementById('datavoid-chatgpt-panel')) {
      updatePanelWithPrediction(panel, prediction, urls, queryData);
    }
    
    // Store search data with prediction
    storeSearchData([queryData]);
    
  } catch (error) {
    console.error('DataVoid: Analysis failed:', error);
    // Remove loading indicator and show error
    const loadingEl = panel.querySelector('.datavoid-loading');
    if (loadingEl) {
      loadingEl.outerHTML = `
        <div class="datavoid-verdict trust-medium">
          <div class="datavoid-verdict-icon">!</div>
          <div class="datavoid-verdict-text">
            <div class="datavoid-verdict-title">Analysis Unavailable</div>
            <div class="datavoid-verdict-subtitle">Check sources manually</div>
          </div>
        </div>
      `;
    }
  }
  
  // Run hallucination detection independently (non-blocking)
  // Show loading state first
  showHallucinationLoading();
  
  detectHallucinationRisk(queryData.query).then(hallucinationResult => {
    if (hallucinationResult && hallucinationResult.success) {
      updatePanelWithHallucination(hallucinationResult);
    } else {
      // Remove loading if failed
      const loadingEl = document.querySelector('.datavoid-hallucination-loading');
      if (loadingEl) loadingEl.remove();
    }
  }).catch(error => {
    console.error('DataVoid: Hallucination detection error:', error);
    const loadingEl = document.querySelector('.datavoid-hallucination-loading');
    if (loadingEl) loadingEl.remove();
  });
}

/**
 * Update the panel with prediction results after async analysis
 */
function updatePanelWithPrediction(panel, prediction, urls, queryData) {
  const body = panel.querySelector('.datavoid-body');
  if (!body) return;
  
  // Replace loading with verdict
  const loadingEl = body.querySelector('.datavoid-loading');
  if (loadingEl) {
    loadingEl.outerHTML = createTrustIndicatorHtml(prediction);
  }
  
  // Add source summary after query
  const queryEl = body.querySelector('.datavoid-query');
  if (queryEl && prediction.domainAnalysis) {
    queryEl.insertAdjacentHTML('afterend', createSourceSummaryHtml(prediction));
  }
  
  // Update source items with tier information
  const sourcesList = body.querySelector('.datavoid-sources');
  if (sourcesList) {
    sourcesList.innerHTML = urls.map((url, i) => createSourceItemHtml(url, i + 1, prediction)).join('');
  }
}

/**
 * Create the trust indicator HTML - Clean Apple-inspired design
 * Updated for binary classification model
 */
function createTrustIndicatorHtml(prediction) {
  // Binary classification messaging
  const messages = {
    'trust-high': {
      title: 'Trustworthy',
      subtitle: 'Information is well documented',
      icon: '✓'
    },
    'trust-medium': {
      title: 'Needs Verification',
      subtitle: 'Verify before trusting',
      icon: '⚠'
    },
    'trust-low': {
      title: 'Needs Verification',
      subtitle: 'Verify before trusting',
      icon: '⚠'
    }
  };
  
  const msg = messages[prediction.bgClass] || messages['trust-medium'];
  
  return `
    <div class="datavoid-verdict ${prediction.bgClass}">
      <div class="datavoid-verdict-icon">${msg.icon}</div>
      <div class="datavoid-verdict-text">
        <div class="datavoid-verdict-title">${msg.title}</div>
        <div class="datavoid-verdict-subtitle">${msg.subtitle}</div>
      </div>
    </div>
  `;
}

/**
 * Create source summary - simplified for clarity
 */
function createSourceSummaryHtml(prediction) {
  const meta = prediction.domainAnalysis ? {
    authoritative: prediction.domainAnalysis.filter(d => d.tier === 'authoritative').length,
    low: prediction.domainAnalysis.filter(d => d.tier === 'low').length,
    total: prediction.domainAnalysis.length
  } : { authoritative: 0, low: 0, total: 0 };

  const items = [];
  
  if (meta.authoritative > 0) {
    items.push(`<span class="datavoid-stat good">${meta.authoritative} trusted source${meta.authoritative > 1 ? 's' : ''}</span>`);
  }
  
  if (meta.low > 0) {
    items.push(`<span class="datavoid-stat caution">${meta.low} questionable</span>`);
  }

  if (items.length === 0) {
    items.push(`<span class="datavoid-stat neutral">${meta.total} sources analyzed</span>`);
  }

  return `<div class="datavoid-source-summary">${items.join('<span class="datavoid-stat-divider">·</span>')}</div>`;
}

function createSourceItemHtml(url, index, prediction) {
  let domain = '';
  let tier = '';
  
  try {
    const urlObj = new URL(url);
    domain = urlObj.hostname.replace('www.', '');
  } catch (e) {
    domain = url.substring(0, 30);
  }
  
  // Get credibility tier if prediction available
  if (prediction && prediction.domainAnalysis) {
    const analysis = prediction.domainAnalysis.find(d => d.url === url);
    if (analysis) {
      tier = analysis.tier;
    }
  }
  
  const favicon = `https://www.google.com/s2/favicons?sz=16&domain=${domain}`;
  
  // Simple dot indicator for quality
  let indicator = '';
  if (tier === 'authoritative') {
    indicator = '<span class="datavoid-dot good" title="Trusted source"></span>';
  } else if (tier === 'low') {
    indicator = '<span class="datavoid-dot caution" title="Questionable source"></span>';
  }
  
  return `
    <a class="datavoid-source" href="${escapeHtml(url)}" target="_blank">
      <img class="datavoid-favicon" src="${favicon}" alt="" onerror="this.style.display='none'">
      <span class="datavoid-domain">${escapeHtml(domain)}</span>
      ${indicator}
      <svg class="datavoid-arrow" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
        <path d="M7 17L17 7M17 7H7M17 7v10"/>
      </svg>
    </a>
  `;
}

function removeSourcesPanel() {
  const panel = document.getElementById('datavoid-chatgpt-panel');
  if (panel) panel.remove();
  currentPrediction = null;
}

function filterUrls(urls) {
  const seen = new Set();
  const filtered = [];
  
  for (const url of urls) {
    // Dedupe (ignore utm_source parameter for comparison)
    let cleanUrl = url;
    try {
      const u = new URL(url);
      u.searchParams.delete('utm_source');
      cleanUrl = u.toString();
    } catch (e) {}
    
    if (seen.has(cleanUrl)) continue;
    seen.add(cleanUrl);
    filtered.push(url);
  }
  
  return filtered;
}

// ============================================================================
// UI - NOTIFICATIONS
// ============================================================================

function showRefreshPrompt() {
  if (!getConversationIdFromUrl()) return;
  if (document.getElementById('datavoid-chatgpt-panel')) return;
  if (document.getElementById('datavoid-refresh-prompt')) return;
  
  const prompt = document.createElement('div');
  prompt.id = 'datavoid-refresh-prompt';
  prompt.className = 'datavoid-refresh-prompt';
  prompt.innerHTML = `
    <div class="datavoid-prompt-content">
      <span class="datavoid-prompt-icon">🔍</span>
      <span class="datavoid-prompt-text">DataVoid: Refresh page to capture search sources</span>
      <button class="datavoid-prompt-btn" id="datavoid-refresh-btn">Refresh</button>
      <button class="datavoid-prompt-close" id="datavoid-close-prompt">×</button>
    </div>
  `;
  
  document.body.appendChild(prompt);
  
  document.getElementById('datavoid-refresh-btn').onclick = () => window.location.reload();
  document.getElementById('datavoid-close-prompt').onclick = () => prompt.remove();
  
  setTimeout(() => prompt.remove(), 20000);
}

function showNoSearchNotification() {
  const existing = document.getElementById('datavoid-notification');
  if (existing) existing.remove();
  
  const notif = document.createElement('div');
  notif.id = 'datavoid-notification';
  notif.className = 'datavoid-notification';
  notif.textContent = '🔍 DataVoid: No search sources in this conversation';
  document.body.appendChild(notif);
  
  setTimeout(() => notif.remove(), 5000);
}

// ============================================================================
// HELPERS
// ============================================================================

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

function makeDraggable(element, handle) {
  let x = 0, y = 0, dx = 0, dy = 0;
  
  handle.style.cursor = 'move';
  handle.onmousedown = function(e) {
    if (e.target.tagName === 'BUTTON') return;
    e.preventDefault();
    dx = e.clientX;
    dy = e.clientY;
    document.onmouseup = () => { document.onmouseup = null; document.onmousemove = null; };
    document.onmousemove = function(e) {
      e.preventDefault();
      x = dx - e.clientX;
      y = dy - e.clientY;
      dx = e.clientX;
      dy = e.clientY;
      element.style.top = (element.offsetTop - y) + 'px';
      element.style.left = (element.offsetLeft - x) + 'px';
      element.style.right = 'auto';
      element.style.bottom = 'auto';
    };
  };
}

function storeSearchData(queries) {
  try {
    const dataToStore = {
      conversationId: currentConversationId,
      queries: queries,
      timestamp: Date.now()
    };
    
    // Include prediction if available
    if (currentPrediction) {
      dataToStore.prediction = {
        category: currentPrediction.category,
        category_full: currentPrediction.category_full,
        label: currentPrediction.label,
        confidence: currentPrediction.confidence,
        trust_score: currentPrediction.trust_score,
        features: currentPrediction.features
      };
    }
    
    chrome.storage?.local?.set({ chatgptSearchData: dataToStore });
    
    chrome.runtime?.sendMessage?.({
      action: 'chatgptSearchData',
      data: dataToStore
    });
  } catch (e) {
    console.warn('DataVoid: Failed to store search data:', e);
  }
}

// ============================================================================
// INITIALIZATION
// ============================================================================

function initialize() {
  console.log('DataVoid: Initializing v2.1 (Trust Prediction + Hallucination Detection)');
  
  currentConversationId = getConversationIdFromUrl();
  
  if (!currentConversationId) {
    console.log('DataVoid: Not on a conversation page');
    return;
  }
  
  console.log('DataVoid: On conversation:', currentConversationId);
  console.log('DataVoid: Waiting for data from injector...');
  
  // If no data received after 5 seconds, show refresh prompt
  setTimeout(() => {
    if (!capturedData) {
      console.log('DataVoid: No data received, showing refresh prompt');
      showRefreshPrompt();
    }
  }, 5000);
  
  // Watch for URL changes (SPA navigation)
  let lastUrl = window.location.href;
  new MutationObserver(() => {
    if (window.location.href !== lastUrl) {
      lastUrl = window.location.href;
      currentConversationId = getConversationIdFromUrl();
      capturedData = null;
      currentPrediction = null;
      currentHallucinationResult = null;
      analyzedQueries.clear();
      removeSourcesPanel();
      document.getElementById('datavoid-refresh-prompt')?.remove();
      document.getElementById('datavoid-notification')?.remove();
      
      if (currentConversationId) {
        console.log('DataVoid: Navigated to:', currentConversationId);
        setTimeout(() => {
          if (!capturedData) {
            showRefreshPrompt();
          }
        }, 5000);
      }
    }
  }).observe(document.body, { childList: true, subtree: true });
  
  console.log('DataVoid: Ready - listening for postMessage from injector');
}

// Run when DOM is ready
if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initialize);
} else {
  initialize();
}
