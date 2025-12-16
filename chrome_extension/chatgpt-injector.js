// DataVoid - ChatGPT Injector Script
// Runs at document_start in MAIN world to intercept fetch BEFORE ChatGPT loads
// Communicates with content script via postMessage

(function() {
  'use strict';
  
  // Store original fetch
  const originalFetch = window.fetch;
  
  // Override fetch to intercept conversation data
  window.fetch = async function(...args) {
    const response = await originalFetch.apply(this, args);
    
    try {
      const url = typeof args[0] === 'string' ? args[0] : args[0]?.url || '';
      
      // Check if this is a conversation GET request
      // Pattern: /backend-api/conversation/{uuid} or /backend-anon/conversation/{uuid}
      const convMatch = url.match(/\/(backend-api|backend-anon)\/conversation\/([a-f0-9-]{36})(?:\?|$)/i);
      
      if (convMatch) {
        const conversationId = convMatch[2];
        
        // Clone response to read it
        const clonedResponse = response.clone();
        const contentType = clonedResponse.headers.get('content-type') || '';
        
        if (contentType.includes('application/json')) {
          try {
            const data = await clonedResponse.json();
            
            // Check if this is conversation data (has mapping property)
            if (data && data.mapping) {
              console.log('[DataVoid Injector] ✓ Captured conversation:', conversationId);
              console.log('[DataVoid Injector] Sending data to content script...');
              
              // Send data to content script via postMessage
              window.postMessage({
                type: 'DATAVOID_CONVERSATION_DATA',
                conversationId: conversationId,
                data: data
              }, '*');
            }
          } catch (e) {
            console.log('[DataVoid Injector] JSON parse error:', e.message);
          }
        }
      }
    } catch (e) {
      // Don't break the page
      console.log('[DataVoid Injector] Error:', e.message);
    }
    
    return response;
  };
  
  console.log('[DataVoid Injector] Fetch interception active');
})();
