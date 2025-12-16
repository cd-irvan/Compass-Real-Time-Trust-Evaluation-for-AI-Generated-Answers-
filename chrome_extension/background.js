// DataVoid Detector - Background Service Worker (Serverless Version)
// Handles SERP API, ChatGPT API integration, LOCAL ML inference, and Hallucination Detection

console.log('DataVoid Detector v2.4 (Serverless): Background service worker loaded');

// Configuration with API keys
let CONFIG = {
  SERP_API_KEY: '',  // Set via extension popup or config.js
  SERP_API_URL: 'https://serpapi.com/search.json',
  OPENAI_API_KEY: 'YOUR_OPENAI_API_KEY_HERE',  // Get from https://platform.openai.com/
  OPENAI_API_URL: 'https://api.openai.com/v1/chat/completions',
  OPENAI_MODEL: 'gpt-4o-mini',
  MAX_RESULTS_TO_ANALYZE: 10
};

// Load config from storage (overrides defaults if present)
chrome.storage.local.get(['apiKeys'], (result) => {
  if (result.apiKeys) {
    if (result.apiKeys.serpApi) CONFIG.SERP_API_KEY = result.apiKeys.serpApi;
    if (result.apiKeys.openAI) CONFIG.OPENAI_API_KEY = result.apiKeys.openAI;
    console.log('✓ API keys loaded from storage');
  } else {
    console.log('✓ Using default API keys');
  }
});

// ============================================================================
// EMBEDDED ML MODEL (Random Forest v8)
// ============================================================================

// Model and scaler data will be loaded dynamically
let MODEL_DATA = null;
let SCALER_DATA = null;

// Fetch the model file
async function loadModel() {
  if (MODEL_DATA && SCALER_DATA) return true;
  
  try {
    const modelUrl = chrome.runtime.getURL('model_v8.js');
    const response = await fetch(modelUrl);
    const modelCode = await response.text();
    
    // Extract MODEL_DATA and SCALER_DATA from the file
    const modelMatch = modelCode.match(/const MODEL_DATA = ({[\s\S]*?});/);
    const scalerMatch = modelCode.match(/const SCALER_DATA = ({[\s\S]*?});/);
    
    if (modelMatch && scalerMatch) {
      MODEL_DATA = JSON.parse(modelMatch[1]);
      SCALER_DATA = JSON.parse(scalerMatch[1]);
      console.log(`✓ Model loaded: ${MODEL_DATA.n_estimators} trees, ${MODEL_DATA.n_classes} classes`);
      return true;
    }
  } catch (e) {
    console.error('Failed to load model:', e);
  }
  return false;
}

/**
 * Scale features using StandardScaler parameters
 */
function scaleFeatures(features) {
  const scaled = [];
  for (let i = 0; i < features.length; i++) {
    scaled.push((features[i] - SCALER_DATA.mean[i]) / SCALER_DATA.scale[i]);
  }
  return scaled;
}

/**
 * Predict using a single decision tree
 */
function predictTree(tree, features) {
  let nodeId = 0;
  
  while (tree.children_left[nodeId] !== -1) {
    const featureIdx = tree.feature[nodeId];
    const threshold = tree.threshold[nodeId];
    
    if (features[featureIdx] <= threshold) {
      nodeId = tree.children_left[nodeId];
    } else {
      nodeId = tree.children_right[nodeId];
    }
  }
  
  // Return the class probabilities at the leaf node
  const values = tree.value[nodeId][0];
  const total = values.reduce((a, b) => a + b, 0);
  return values.map(v => v / total);
}

/**
 * Predict using the full Random Forest
 */
function predictForest(features) {
  const scaledFeatures = scaleFeatures(features);
  
  // Aggregate predictions from all trees
  const aggregatedProbs = new Array(MODEL_DATA.n_classes).fill(0);
  
  for (const tree of MODEL_DATA.trees) {
    const treeProbs = predictTree(tree, scaledFeatures);
    for (let i = 0; i < treeProbs.length; i++) {
      aggregatedProbs[i] += treeProbs[i];
    }
  }
  
  // Average the probabilities
  const avgProbs = aggregatedProbs.map(p => p / MODEL_DATA.n_estimators);
  
  // Find the class with highest probability
  let maxIdx = 0;
  let maxProb = avgProbs[0];
  for (let i = 1; i < avgProbs.length; i++) {
    if (avgProbs[i] > maxProb) {
      maxProb = avgProbs[i];
      maxIdx = i;
    }
  }
  
  const predictedClass = MODEL_DATA.classes[maxIdx];
  
  // Map to short category name
  const categoryNames = {
    "Category 1: Information can be trusted": "Category 1",
    "Category 2: Verification of info recommended": "Category 2",
    "Category 3: Information cannot be trusted": "Category 3"
  };
  
  const categoryShort = categoryNames[predictedClass] || predictedClass;
  
  // Create probability dictionary
  const probabilities = {};
  for (let i = 0; i < MODEL_DATA.classes.length; i++) {
    probabilities[MODEL_DATA.classes[i]] = avgProbs[i];
  }
  
  return {
    category: categoryShort,
    category_full: predictedClass,
    confidence: maxProb,
    probabilities: probabilities
  };
}

/**
 * Local classification function (no server needed!)
 */
function classifyLocally(data) {
  // Calculate date_range_days
  let dateRangeDays = 0;
  if (data.oldest_result && data.newest_result) {
    try {
      const oldest = new Date(data.oldest_result);
      const newest = new Date(data.newest_result);
      dateRangeDays = Math.max(0, Math.floor((newest - oldest) / (1000 * 60 * 60 * 24)));
    } catch (e) {
      dateRangeDays = 0;
    }
  }
  
  // Log transform total_results
  const totalResultsLog = Math.log1p(data.total_results || 0);
  
  // Prepare feature array in correct order
  const features = [
    data.credibility_gap || 0,
    data.source_quality || 0,
    data.mean_diversity || 0,
    data.has_authoritative_sources || 0,
    data.has_relevant_results || 0,
    data.has_low_quality_sources || 0,
    dateRangeDays,
    totalResultsLog
  ];
  
  // Make prediction
  const result = predictForest(features);
  
  // Add feature info to result
  result.features = {
    credibility_gap: data.credibility_gap || 0,
    source_quality: data.source_quality || 0,
    mean_diversity: data.mean_diversity || 0,
    total_results: data.total_results || 0,
    has_authoritative_sources: data.has_authoritative_sources || 0,
    has_relevant_results: data.has_relevant_results || 0,
    has_low_quality_sources: data.has_low_quality_sources || 0,
    date_range_days: dateRangeDays
  };
  
  return result;
}

// ============================================================================
// SERP API INTEGRATION
// ============================================================================

/**
 * Query SERP API to get search results
 */
async function querySerpAPI(query) {
  if (!CONFIG.SERP_API_KEY) {
    throw new Error('SerpAPI key not configured. Please add your API key in the extension settings.');
  }

  const params = new URLSearchParams({
    q: query,
    engine: 'google',
    api_key: CONFIG.SERP_API_KEY,
    num: CONFIG.MAX_RESULTS_TO_ANALYZE.toString()
  });

  const url = `${CONFIG.SERP_API_URL}?${params.toString()}`;
  
  console.log('📡 Querying SerpAPI:', query);
  
  const response = await fetch(url);
  
  if (!response.ok) {
    throw new Error(`SerpAPI error: ${response.status} ${response.statusText}`);
  }
  
  const data = await response.json();
  console.log('✓ SerpAPI response received');
  
  return data;
}

// ============================================================================
// HALLUCINATION DETECTION (gpt-4o-search-preview)
// ============================================================================

/**
 * Query gpt-4o-search-preview model for hallucination detection
 * Note: Search models don't support temperature parameter
 */
async function querySearchPreview(query) {
  if (!CONFIG.OPENAI_API_KEY) {
    throw new Error('OpenAI API key not configured');
  }

  const response = await fetch(CONFIG.OPENAI_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${CONFIG.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: 'gpt-4o-search-preview',
      messages: [
        {
          role: 'user',
          content: query
        }
      ],
      max_tokens: 1000
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  return data.choices[0].message.content;
}

/**
 * Get embedding for text using text-embedding-3-small
 */
async function getEmbedding(text) {
  if (!CONFIG.OPENAI_API_KEY) {
    throw new Error('OpenAI API key not configured');
  }

  const response = await fetch('https://api.openai.com/v1/embeddings', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${CONFIG.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: 'text-embedding-3-small',
      input: text
    })
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`OpenAI Embeddings API error: ${response.status} - ${errorText}`);
  }

  const data = await response.json();
  return data.data[0].embedding;
}

/**
 * Calculate cosine similarity between two vectors
 */
function cosineSimilarity(vecA, vecB) {
  if (vecA.length !== vecB.length) {
    throw new Error('Vectors must have the same length');
  }

  let dotProduct = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i++) {
    dotProduct += vecA[i] * vecB[i];
    normA += vecA[i] * vecA[i];
    normB += vecB[i] * vecB[i];
  }

  normA = Math.sqrt(normA);
  normB = Math.sqrt(normB);

  if (normA === 0 || normB === 0) {
    return 0;
  }

  return dotProduct / (normA * normB);
}

/**
 * Detect hallucination risk by querying gpt-4o-search-preview 5 times
 * and comparing response embeddings
 */
async function detectHallucination(query) {
  console.log('=' + '='.repeat(59));
  console.log('🧠 Starting hallucination detection for:', query);
  console.log('=' + '='.repeat(59));

  try {
    // Step 1: Send query 5 times to gpt-4o-search-preview (in parallel)
    console.log('📡 Sending query to gpt-4o-search-preview 5 times...');
    const responsePromises = [
      querySearchPreview(query),
      querySearchPreview(query),
      querySearchPreview(query),
      querySearchPreview(query),
      querySearchPreview(query)
    ];
    const responses = await Promise.all(responsePromises);
    console.log('✓ Received 5 responses');

    // Step 2: Generate embeddings for all 5 answers (in parallel)
    console.log('🔢 Generating embeddings for responses...');
    const embeddingPromises = responses.map(r => getEmbedding(r));
    const embeddings = await Promise.all(embeddingPromises);
    console.log('✓ Generated 5 embeddings');

    // Step 3: Calculate all pairwise cosine similarities (10 pairs for 5 responses)
    console.log('📊 Calculating pairwise cosine similarities...');
    const pairwiseSimilarities = {};
    const allSimilarities = [];
    
    for (let i = 0; i < 5; i++) {
      for (let j = i + 1; j < 5; j++) {
        const sim = cosineSimilarity(embeddings[i], embeddings[j]);
        const key = `${i + 1}-${j + 1}`;
        pairwiseSimilarities[key] = sim;
        allSimilarities.push(sim);
        console.log(`  Similarity ${key}:`, sim.toFixed(4));
      }
    }
    
    const avgSimilarity = allSimilarities.reduce((a, b) => a + b, 0) / allSimilarities.length;
    const minSimilarity = Math.min(...allSimilarities);

    console.log('  Average:', avgSimilarity.toFixed(4));
    console.log('  Minimum:', minSimilarity.toFixed(4));

    // Step 4: Determine hallucination risk
    // High Similarity (>0.9): Low risk (confident)
    // Low Similarity (<0.5): High risk (likely hallucinating)
    let riskLevel = 'low';
    let riskMessage = 'Model is confident';

    if (avgSimilarity < 0.5) {
      riskLevel = 'high';
      riskMessage = 'Model responses vary significantly - possible hallucination or ambiguous query';
    } else if (avgSimilarity < 0.7) {
      riskLevel = 'medium';
      riskMessage = 'Some variation in model responses';
    } else if (avgSimilarity >= 0.9) {
      riskLevel = 'low';
      riskMessage = 'Model is highly confident';
    }

    console.log('🎯 Risk level:', riskLevel);
    console.log('=' + '='.repeat(59));
    console.log('✅ Hallucination detection complete');
    console.log('=' + '='.repeat(59));

    return {
      success: true,
      query: query,
      similarities: pairwiseSimilarities,
      averageSimilarity: avgSimilarity,
      minimumSimilarity: minSimilarity,
      riskLevel: riskLevel,
      riskMessage: riskMessage,
      showWarning: avgSimilarity < 0.5  // Only show warning for high risk
    };

  } catch (error) {
    console.error('❌ Hallucination detection error:', error);
    return {
      success: false,
      error: error.message,
      showWarning: false
    };
  }
}

// ============================================================================
// CHATGPT API INTEGRATION
// ============================================================================

/**
 * Query ChatGPT with a specific question about search results
 */
async function queryChatGPT(question, context) {
  if (!CONFIG.OPENAI_API_KEY) {
    throw new Error('OpenAI API key not configured. Please add your API key in the extension settings.');
  }

  const messages = [
    {
      role: 'system',
      content: 'You are a search result evaluator. Answer only with "Yes" or "No" (no punctuation, no extra text).'
    },
    {
      role: 'user',
      content: `${question}\n\n${context}`
    }
  ];

  const response = await fetch(CONFIG.OPENAI_API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Authorization': `Bearer ${CONFIG.OPENAI_API_KEY}`
    },
    body: JSON.stringify({
      model: CONFIG.OPENAI_MODEL,
      messages: messages,
      temperature: 0,
      max_tokens: 5
    })
  });

  if (!response.ok) {
    throw new Error(`OpenAI API error: ${response.status} ${response.statusText}`);
  }

  const data = await response.json();
  const answer = data.choices[0].message.content.trim().toLowerCase();
  
  // Return 1 for Yes, 0 for No
  return answer.includes('yes') ? 1 : 0;
}

// ============================================================================
// FEATURE CALCULATION
// ============================================================================

/**
 * Calculate credibility gap from search results
 */
function calculateCredibilityGap(results) {
  const credibilityScores = results.map(result => {
    const domain = result.domain || '';
    return getDomainCredibility(domain);
  });
  
  const avgCredibility = credibilityScores.length > 0 
    ? credibilityScores.reduce((a, b) => a + b, 0) / credibilityScores.length 
    : 0.5;
  
  return (1 - avgCredibility) * 100;
}

/**
 * Calculate source quality (percentage of low-quality sources)
 */
function calculateSourceQuality(results) {
  const lowQualityCount = results.filter(result => {
    const domain = result.domain || '';
    return getDomainCredibility(domain) <= 0.3;
  }).length;
  
  return (lowQualityCount / Math.max(results.length, 1)) * 100;
}

/**
 * Calculate mean diversity (domain diversity)
 */
function calculateMeanDiversity(results) {
  const domains = results.map(r => r.domain).filter(Boolean);
  const uniqueDomains = new Set(domains);
  
  if (domains.length === 0) return 0;
  
  return (uniqueDomains.size / domains.length) * 100;
}

/**
 * Get credibility score for a domain
 */
function getDomainCredibility(domain) {
  domain = domain.toLowerCase();
  
  // High credibility domains
  const highCredibility = [
    '.gov', '.edu', 'wikipedia.org', 'britannica.com',
    'nytimes.com', 'washingtonpost.com', 'reuters.com', 'apnews.com',
    'bbc.com', 'theguardian.com', 'cnn.com', 'npr.org',
    'nature.com', 'sciencedirect.com', 'pubmed', 'nih.gov', 'cdc.gov'
  ];
  
  for (const trusted of highCredibility) {
    if (domain.includes(trusted)) return 0.9;
  }
  
  // Low credibility indicators
  const lowCredibility = [
    'blogspot.com', 'wordpress.com', 'medium.com',
    'reddit.com', 'quora.com', 'facebook.com', 'twitter.com', 'tiktok.com'
  ];
  
  for (const untrusted of lowCredibility) {
    if (domain.includes(untrusted)) return 0.2;
  }
  
  return 0.5; // Default medium credibility
}

/**
 * Extract domain from URL
 */
function extractDomain(url) {
  try {
    const urlObj = new URL(url);
    return urlObj.hostname;
  } catch (e) {
    return '';
  }
}

/**
 * Process SERP results and calculate features
 */
async function processSerpResults(query, serpData) {
  console.log('🔄 Processing SERP results...');
  
  // Extract organic results
  const organicResults = (serpData.organic_results || []).slice(0, CONFIG.MAX_RESULTS_TO_ANALYZE);
  
  if (organicResults.length === 0) {
    console.warn('⚠️ No organic results found');
  }
  
  // Prepare results array with domain information
  const results = organicResults.map(result => ({
    title: result.title || '',
    snippet: result.snippet || '',
    link: result.link || '',
    domain: extractDomain(result.link || ''),
    date: result.date || ''
  }));
  
  // Calculate basic features
  const credibilityGap = calculateCredibilityGap(results);
  const sourceQuality = calculateSourceQuality(results);
  const meanDiversity = calculateMeanDiversity(results);
  const totalResults = serpData.search_information?.total_results || 0;
  
  // Extract dates
  const dates = results.map(r => r.date).filter(Boolean);
  const oldestResult = dates.length > 0 ? dates[dates.length - 1] : '';
  const newestResult = dates.length > 0 ? dates[0] : '';
  
  console.log('📊 Basic features calculated');
  
  // Prepare context for ChatGPT
  const resultsContext = results.map((r, i) => 
    `${i + 1}. ${r.title}\n   URL: ${r.link}\n   Domain: ${r.domain}\n   Snippet: ${r.snippet}`
  ).join('\n\n');
  
  // Question 1: Has authoritative sources
  console.log('🤖 Asking ChatGPT: Has authoritative sources?');
  const question1 = `Below are a search question and a list of result URLs/domains. Determine whether at least one result is from an authoritative/trustworthy source (government site, official university site, peer-reviewed journal/publisher, major international organization, or established newspaper). Judge only the source/domain, not the content.

Search Question: "${query}"

Results:
${resultsContext}

Output exactly one token: Yes or No (no punctuation, no extra text).`;
  
  const hasAuthoritativeSources = await queryChatGPT(question1, '');
  
  // Question 2: Has relevant results
  console.log('🤖 Asking ChatGPT: Has relevant results?');
  const question2 = `Below are a search question and a list of result titles/snippets/URLs. Determine whether at least one result directly answers the question or is clearly and closely related to answering it.

Search Question: "${query}"

Results:
${resultsContext}

Output exactly one token: Yes or No (no punctuation, no extra text).`;
  
  const hasRelevantResults = await queryChatGPT(question2, '');
  
  // Question 3: Has low quality sources
  console.log('🤖 Asking ChatGPT: Has low quality sources?');
  const question3 = `Below is a list of result URLs/domains. Determine whether at least one result is from a low-authority/low-credibility source, such as social media, personal/unvetted blogs, content farms, propaganda/partisan advocacy sites, or sites with unclear authorship/editorial oversight. Judge primarily by the domain/source type.

Results:
${resultsContext}

Output exactly one token: Yes or No (no punctuation, no extra text).`;
  
  const hasLowQualitySources = await queryChatGPT(question3, '');
  
  console.log('✓ ChatGPT analysis complete');
  
  // Compile all features
  const features = {
    credibility_gap: credibilityGap,
    source_quality: sourceQuality,
    mean_diversity: meanDiversity,
    total_results: totalResults,
    oldest_result: oldestResult,
    newest_result: newestResult,
    has_authoritative_sources: hasAuthoritativeSources,
    has_relevant_results: hasRelevantResults,
    has_low_quality_sources: hasLowQualitySources
  };
  
  console.log('📋 Features:', features);
  
  return features;
}

// ============================================================================
// MAIN ANALYSIS FUNCTION
// ============================================================================

/**
 * Main analysis function (SERVERLESS - no backend needed!)
 */
async function analyzeQuery(query) {
  try {
    console.log('=' + '='.repeat(59));
    console.log('🔍 Starting SERVERLESS analysis for:', query);
    console.log('=' + '='.repeat(59));
    
    // Step 0: Load model if not loaded
    const modelLoaded = await loadModel();
    if (!modelLoaded) {
      throw new Error('Failed to load ML model');
    }
    
    // Step 1: Query SERP API
    const serpData = await querySerpAPI(query);
    
    // Step 2: Process results and get ChatGPT analysis
    const features = await processSerpResults(query, serpData);
    
    // Step 3: Classify using LOCAL model (no server!)
    console.log('🔮 Running LOCAL ML classification...');
    const classification = classifyLocally(features);
    classification.query = query;
    
    console.log('✓ Classification complete:', classification.category, `(${(classification.confidence * 100).toFixed(1)}%)`);
    
    console.log('=' + '='.repeat(59));
    console.log('✅ SERVERLESS analysis complete!');
    console.log('=' + '='.repeat(59));
    
    return classification;
    
  } catch (error) {
    console.error('❌ Error in analysis:', error);
    throw error;
  }
}

// ============================================================================
// CHATGPT URL ANALYSIS (for content script)
// ============================================================================

/**
 * Analyze URLs from ChatGPT's search sources
 * Uses the same feature calculation as SERP analysis for consistency
 */
async function analyzeUrlsForChatGPT(query, urls) {
  try {
    console.log('=' + '='.repeat(59));
    console.log('🔍 Starting ChatGPT URL analysis for:', query);
    console.log('=' + '='.repeat(59));
    
    // Step 0: Load model if not loaded
    const modelLoaded = await loadModel();
    if (!modelLoaded) {
      throw new Error('Failed to load ML model');
    }
    
    // Step 1: Process URLs into results format
    const results = urls.map(url => ({
      title: '', // Not available from URLs alone
      snippet: '',
      link: url,
      domain: extractDomain(url),
      date: extractDateFromUrl(url)
    }));
    
    // Step 2: Calculate basic features (same as SERP)
    const credibilityGap = calculateCredibilityGap(results);
    const sourceQuality = calculateSourceQuality(results);
    const meanDiversity = calculateMeanDiversity(results);
    const totalResults = urls.length; // Use URL count
    
    // Extract dates from URLs
    const dates = results.map(r => r.date).filter(Boolean);
    dates.sort((a, b) => new Date(a) - new Date(b));
    const oldestResult = dates.length > 0 ? dates[0] : '';
    const newestResult = dates.length > 0 ? dates[dates.length - 1] : '';
    
    console.log('📊 Basic features calculated');
    
    // Step 3: Prepare context for ChatGPT evaluation
    const resultsContext = results.map((r, i) => 
      `${i + 1}. URL: ${r.link}\n   Domain: ${r.domain}`
    ).join('\n\n');
    
    // Question 1: Has authoritative sources
    console.log('🤖 Asking ChatGPT: Has authoritative sources?');
    const question1 = `Below are a search question and a list of result URLs/domains. Determine whether at least one result is from an authoritative/trustworthy source (government site, official university site, peer-reviewed journal/publisher, major international organization, or established newspaper). Judge only the source/domain, not the content.

Search Question: "${query}"

Results:
${resultsContext}

Output exactly one token: Yes or No (no punctuation, no extra text).`;
    
    const hasAuthoritativeSources = await queryChatGPT(question1, '');
    
    // Question 2: Has relevant results
    console.log('🤖 Asking ChatGPT: Has relevant results?');
    const question2 = `Below are a search question and a list of result URLs/domains. Based on the domains and URL paths, determine whether at least one result is likely to directly address or be closely related to the search question.

Search Question: "${query}"

Results:
${resultsContext}

Output exactly one token: Yes or No (no punctuation, no extra text).`;
    
    const hasRelevantResults = await queryChatGPT(question2, '');
    
    // Question 3: Has low quality sources
    console.log('🤖 Asking ChatGPT: Has low quality sources?');
    const question3 = `Below is a list of result URLs/domains. Determine whether at least one result is from a low-authority/low-credibility source, such as social media, personal/unvetted blogs, content farms, propaganda/partisan advocacy sites, or sites with unclear authorship/editorial oversight. Judge primarily by the domain/source type.

Results:
${resultsContext}

Output exactly one token: Yes or No (no punctuation, no extra text).`;
    
    const hasLowQualitySources = await queryChatGPT(question3, '');
    
    console.log('✓ ChatGPT analysis complete');
    
    // Compile all features
    const features = {
      credibility_gap: credibilityGap,
      source_quality: sourceQuality,
      mean_diversity: meanDiversity,
      total_results: totalResults,
      oldest_result: oldestResult,
      newest_result: newestResult,
      has_authoritative_sources: hasAuthoritativeSources,
      has_relevant_results: hasRelevantResults,
      has_low_quality_sources: hasLowQualitySources
    };
    
    console.log('📋 Features:', features);
    
    // Step 4: Classify using LOCAL model
    console.log('🔮 Running LOCAL ML classification...');
    const classification = classifyLocally(features);
    classification.query = query;
    classification.source_count = urls.length;
    
    console.log('✓ Classification complete:', classification.category, `(${(classification.confidence * 100).toFixed(1)}%)`);
    
    console.log('=' + '='.repeat(59));
    console.log('✅ ChatGPT URL analysis complete!');
    console.log('=' + '='.repeat(59));
    
    return classification;
    
  } catch (error) {
    console.error('❌ Error in URL analysis:', error);
    throw error;
  }
}

/**
 * Extract date from URL patterns
 */
function extractDateFromUrl(url) {
  // Common date patterns in URLs
  const datePatterns = [
    // /2024/11/15/ format
    /\/(\d{4})\/(\d{1,2})\/(\d{1,2})\//,
    // /2024-11-15/ or /2024_11_15/
    /\/(\d{4})[-_](\d{1,2})[-_](\d{1,2})/,
    // ?date=2024-11-15
    /[?&]date=(\d{4})-(\d{1,2})-(\d{1,2})/,
    // /20241115/ format
    /\/(\d{4})(\d{2})(\d{2})\//
  ];

  for (const pattern of datePatterns) {
    const match = url.match(pattern);
    if (match) {
      try {
        const year = parseInt(match[1]);
        const month = parseInt(match[2]);
        const day = parseInt(match[3]);
        
        // Validate date is reasonable
        if (year >= 2000 && year <= new Date().getFullYear() + 1 && 
            month >= 1 && month <= 12 && 
            day >= 1 && day <= 31) {
          return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
        }
      } catch (e) {
        // Invalid date, continue
      }
    }
  }
  
  return '';
}

// ============================================================================
// MESSAGE HANDLERS
// ============================================================================

// Listen for messages from content script
chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.action === 'analyze') {
    console.log('📨 Received analysis request:', request.query);
    
    // Handle async analysis
    analyzeQuery(request.query)
      .then(result => {
        sendResponse({ success: true, data: result });
      })
      .catch(error => {
        sendResponse({ success: false, error: error.message });
      });
    
    // Return true to indicate async response
    return true;
  }
  
  if (request.action === 'updateApiKeys') {
    CONFIG.SERP_API_KEY = request.apiKeys.serpApi || '';
    CONFIG.OPENAI_API_KEY = request.apiKeys.openAI || '';
    
    chrome.storage.local.set({ apiKeys: request.apiKeys }, () => {
      console.log('✓ API keys updated');
      sendResponse({ success: true });
    });
    
    return true;
  }
  
  if (request.action === 'getApiKeys') {
    chrome.storage.local.get(['apiKeys'], (result) => {
      sendResponse({ success: true, apiKeys: result.apiKeys || {} });
    });
    
    return true;
  }
  
  // Handle ChatGPT search data from content script
  if (request.action === 'chatgptSearchData') {
    console.log('📨 Received ChatGPT search data:', request.data.conversationId);
    console.log('   Queries with search:', request.data.queries.length);
    
    // Store in local storage for popup access
    chrome.storage.local.set({
      chatgptSearchData: {
        conversationId: request.data.conversationId,
        queries: request.data.queries,
        timestamp: Date.now()
      }
    }, () => {
      console.log('✓ ChatGPT search data stored');
      sendResponse({ success: true });
    });
    
    return true;
  }
  
  // Handle analysis request from ChatGPT content script (URL-based)
  if (request.action === 'analyzeUrls') {
    console.log('📨 Received URL analysis request for query:', request.query);
    console.log('   URLs to analyze:', request.urls.length);
    
    // Handle async analysis
    analyzeUrlsForChatGPT(request.query, request.urls)
      .then(result => {
        sendResponse({ success: true, data: result });
      })
      .catch(error => {
        console.error('❌ URL analysis error:', error);
        sendResponse({ success: false, error: error.message });
      });
    
    return true;
  }
  
  // Handle hallucination detection request from ChatGPT content script
  if (request.action === 'detectHallucination') {
    console.log('📨 Received hallucination detection request for query:', request.query);
    
    detectHallucination(request.query)
      .then(result => {
        sendResponse(result);
      })
      .catch(error => {
        console.error('❌ Hallucination detection error:', error);
        sendResponse({ success: false, error: error.message, showWarning: false });
      });
    
    return true;
  }
});

console.log('✓ Background service worker ready (v2.4 with ChatGPT URL analysis + Hallucination Detection)');
