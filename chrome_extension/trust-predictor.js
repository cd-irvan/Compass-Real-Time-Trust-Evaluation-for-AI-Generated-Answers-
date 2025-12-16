// DataVoid - Trust Predictor Module
// Uses the embedded Logistic Regression binary classifier
// Updated to use Binary Classification: Well Documented vs Needs Verification

const TrustPredictor = (function() {
  'use strict';

  // ============================================================================
  // BINARY CLASSIFICATION CATEGORIES
  // ============================================================================
  
  const CATEGORY_DISPLAY = {
    "Well Documented": {
      short: "Well Documented",
      label: "Information is well documented",
      color: "#4CAF50",
      icon: "✓",
      bgClass: "trust-high",
      description: "This information appears to be well-documented with reliable sources."
    },
    "Needs Verification": {
      short: "Needs Verification",
      label: "Verification recommended",
      color: "#FF9800",
      icon: "⚠",
      bgClass: "trust-medium",
      description: "This information should be verified with additional sources before trusting."
    }
  };

  /**
   * Predict trust category using the Logistic Regression model
   * 
   * @param {Object} features - Features from SourceAnalyzer
   * @returns {Object} Prediction result
   */
  function predict(features) {
    // Check if the binary model is loaded
    if (typeof predictBinary !== 'function') {
      console.error('❌ Binary model not loaded! Using fallback prediction.');
      return fallbackPredict(features);
    }

    // Call the binary logistic regression predictor
    try {
      const prediction = predictBinary(features);
      
      // Get display information
      const categoryInfo = CATEGORY_DISPLAY[prediction.className];
      
      // Format response for compatibility with existing code
      return {
        category: categoryInfo.short,
        category_full: prediction.className,
        label: categoryInfo.label,
        color: categoryInfo.color,
        icon: categoryInfo.icon,
        bgClass: categoryInfo.bgClass,
        confidence: prediction.confidence,
        probabilities: prediction.probabilities,
        rawScore: prediction.rawScore,
        description: categoryInfo.description,
        features: features,
        model: 'Logistic Regression (Binary)'
      };
    } catch (error) {
      console.error('❌ Error in prediction:', error);
      return fallbackPredict(features);
    }
  }

  /**
   * Fallback prediction if model is not loaded
   * Uses simple heuristics based on key features
   */
  function fallbackPredict(features) {
    console.warn('⚠ Using fallback prediction method');
    
    const hasAuthoritative = features.has_authoritative_sources || 0;
    const hasLowQuality = features.has_low_quality_sources || 0;
    const hasRelevant = features.has_relevant_results || 0;
    const credibilityGap = features.credibility_gap || 50;
    
    // Simple decision: if has authoritative AND no low quality AND low credibility gap
    const isWellDocumented = (
      hasAuthoritative === 1 && 
      hasLowQuality === 0 && 
      hasRelevant === 1 &&
      credibilityGap < 45
    );
    
    const className = isWellDocumented ? "Well Documented" : "Needs Verification";
    const categoryInfo = CATEGORY_DISPLAY[className];
    const confidence = 0.5; // Low confidence for fallback
    
    return {
      category: categoryInfo.short,
      category_full: className,
      label: categoryInfo.label,
      color: categoryInfo.color,
      icon: categoryInfo.icon,
      bgClass: categoryInfo.bgClass,
      confidence: confidence,
      probabilities: {
        'Well Documented': isWellDocumented ? 0.7 : 0.3,
        'Needs Verification': isWellDocumented ? 0.3 : 0.7
      },
      description: categoryInfo.description,
      features: features,
      model: 'Fallback Heuristic'
    };
  }

  /**
   * Get display info for a category
   */
  function getCategoryDisplay(categoryName) {
    return CATEGORY_DISPLAY[categoryName] || CATEGORY_DISPLAY["Needs Verification"];
  }

  /**
   * Generate a human-readable explanation of the prediction
   */
  function explainPrediction(prediction) {
    const explanations = [];
    const f = prediction.features;
    
    // Check if we have feature data
    if (!f) {
      return ['Prediction based on available source analysis'];
    }

    // Authoritative sources
    if (f.has_authoritative_sources === 1) {
      explanations.push("✓ Includes authoritative sources");
    } else {
      explanations.push("✗ No authoritative sources found");
    }

    // Low quality sources
    if (f.has_low_quality_sources === 1) {
      if ((f.source_quality || 0) > 30) {
        explanations.push("⚠ Contains significant low-quality sources");
      } else {
        explanations.push("⚠ Contains some low-quality sources");
      }
    } else {
      explanations.push("✓ No low-quality sources detected");
    }

    // Relevant results
    if (f.has_relevant_results === 1) {
      explanations.push("✓ Relevant results found");
    } else {
      explanations.push("✗ Limited relevant results");
    }

    // Credibility gap
    const credGap = f.credibility_gap || 50;
    if (credGap < 40) {
      explanations.push("✓ High source credibility");
    } else if (credGap > 55) {
      explanations.push("⚠ Mixed or low source credibility");
    }

    // Diversity
    const diversity = f.mean_diversity || 0;
    if (diversity >= 90) {
      explanations.push("✓ Good source diversity");
    } else if (diversity < 60) {
      explanations.push("⚠ Limited source diversity");
    }

    // Confidence level
    const conf = prediction.confidence || 0;
    if (conf >= 0.8) {
      explanations.push(`🎯 High confidence prediction (${(conf * 100).toFixed(0)}%)`);
    } else if (conf < 0.5) {
      explanations.push(`⚠ Low confidence prediction (${(conf * 100).toFixed(0)}%)`);
    }

    return explanations;
  }

  /**
   * Get a confidence level description
   */
  function getConfidenceLevel(confidence) {
    if (confidence >= 0.8) return 'High';
    if (confidence >= 0.6) return 'Medium';
    if (confidence >= 0.4) return 'Low';
    return 'Very Low';
  }

  /**
   * Get recommendation based on prediction
   */
  function getRecommendation(prediction) {
    if (prediction.category_full === "Well Documented") {
      if (prediction.confidence >= 0.7) {
        return "This information appears reliable based on source analysis.";
      } else {
        return "This information appears documented, but verify if critical.";
      }
    } else {
      if (prediction.confidence >= 0.7) {
        return "Strongly recommend verifying this information with additional sources.";
      } else {
        return "Consider verifying this information before relying on it.";
      }
    }
  }

  // ============================================================================
  // PUBLIC API
  // ============================================================================

  return {
    predict,
    getCategoryDisplay,
    explainPrediction,
    getConfidenceLevel,
    getRecommendation,
    CATEGORY_DISPLAY
  };

})();

// Export for use in other scripts
if (typeof window !== 'undefined') {
  window.TrustPredictor = TrustPredictor;
}

console.log('✓ DataVoid Trust Predictor loaded (Binary Logistic Regression)');
