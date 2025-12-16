// DataVoid Detector - Logistic Regression Model (Binary Classification)
// Auto-generated from Python model - DO NOT EDIT MANUALLY
// Generated: 2025-12-05 20:00:31
// Model Type: Logistic Regression (C=0.1, L2 penalty)
// Test Accuracy: 0.7619
// Test ROC-AUC: 0.7740

const MODEL_DATA_BINARY = {
  modelType: 'logistic_regression',
  classes: ["Well Documented", "Needs Verification"],
  
  // Feature names in order
  featureNames: ["credibility_gap", "source_quality", "mean_diversity", "total_results", "oldest_result", "newest_result", "has_authoritative_sources", "has_relevant_results", "has_low_quality_sources"],
  
  // Model coefficients (weights for each feature)
  coefficients: [0.034747, 0.242199, 0.036819, 0.087754, -0.054667, 0.052269, -0.675031, -0.519463, 0.523668],
  
  // Model intercept (bias term)
  intercept: 0.616543,
  
  // Scaler parameters (for feature standardization)
  scaler: {
    mean: [48.71509, 13.413174, 92.694132, 195268651.377246, 729.808383, 1773.39521, 0.57485, 0.868263, 0.652695],
    scale: [8.534075, 12.51454, 17.26321, 477794641.551222, 1303.07165, 677.154693, 0.494366, 0.338204, 0.476114]
  },
  
  // Performance metrics
  performance: {
    testAccuracy: 0.7619,
    testRocAuc: 0.7740
  }
};

/**
 * Logistic function (sigmoid)
 * @param {number} z - Input value
 * @returns {number} Probability between 0 and 1
 */
function sigmoid(z) {
  return 1 / (1 + Math.exp(-z));
}

/**
 * Predict class probabilities using Logistic Regression
 * @param {Object} features - Raw feature values
 * @returns {Object} Prediction result with probabilities
 */
function predictBinary(features) {
  // Extract features in correct order
  const featureValues = MODEL_DATA_BINARY.featureNames.map(name => {
    return features[name] !== undefined ? features[name] : 0;
  });
  
  // Standardize features using scaler
  const scaledFeatures = featureValues.map((value, i) => {
    return (value - MODEL_DATA_BINARY.scaler.mean[i]) / MODEL_DATA_BINARY.scaler.scale[i];
  });
  
  // Calculate linear combination: z = intercept + sum(coef * feature)
  let z = MODEL_DATA_BINARY.intercept;
  for (let i = 0; i < scaledFeatures.length; i++) {
    z += MODEL_DATA_BINARY.coefficients[i] * scaledFeatures[i];
  }
  
  // Apply sigmoid to get probability of "Needs Verification"
  const probNeedsVerification = sigmoid(z);
  const probWellDocumented = 1 - probNeedsVerification;
  
  // Determine predicted class
  const predictedClass = probNeedsVerification >= 0.5 ? 1 : 0;
  const className = MODEL_DATA_BINARY.classes[predictedClass];
  
  // Calculate confidence (distance from decision boundary)
  const confidence = Math.abs(probNeedsVerification - 0.5) * 2; // Scale to 0-1
  
  return {
    class: predictedClass,
    className: className,
    probabilities: {
      'Well Documented': probWellDocumented,
      'Needs Verification': probNeedsVerification
    },
    confidence: confidence,
    rawScore: z,
    features: features
  };
}

/**
 * Get color and styling based on prediction
 * @param {string} className - Predicted class name
 * @returns {Object} Display information
 */
function getDisplayInfo(className) {
  if (className === 'Well Documented') {
    return {
      color: '#4CAF50',
      backgroundColor: '#E8F5E9',
      icon: '✓',
      label: 'Well Documented',
      description: 'This information appears to be well-documented and trustworthy.'
    };
  } else {
    return {
      color: '#FF9800',
      backgroundColor: '#FFF3E0',
      icon: '⚠',
      label: 'Needs Verification',
      description: 'This information should be verified before trusting.'
    };
  }
}

// Export for use in Chrome extension
if (typeof window !== 'undefined') {
  window.MODEL_DATA_BINARY = MODEL_DATA_BINARY;
  window.predictBinary = predictBinary;
  window.getDisplayInfo = getDisplayInfo;
}

console.log('✓ DataVoid Binary Logistic Regression Model loaded');
console.log('  Test Accuracy:', MODEL_DATA_BINARY.performance.testAccuracy);
console.log('  Test ROC-AUC:', MODEL_DATA_BINARY.performance.testRocAuc);
