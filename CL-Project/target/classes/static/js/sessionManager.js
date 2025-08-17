// sessionManager.js

window.SessionManager = {
  /**
   * Stores the Job ID in session storage to persist it across pages.
   * @param {string} jobId - The analysis Job ID to save.
   */
  saveJobId: function(jobId) {
    if (jobId) {
      sessionStorage.setItem('currentJobId', jobId);
      console.log(`Job ID ${jobId} saved to session storage.`);
    }
  },

  /**
   * Retrieves the Job ID from session storage.
   * @returns {string|null} The stored Job ID or null if not found.
   */
  getJobId: function() {
    const jobId = sessionStorage.getItem('currentJobId');
    return jobId;
  },

  /**
   * Clears the Job ID from session storage.
   */
  clearJobId: function() {
    sessionStorage.removeItem('currentJobId');
    console.log('Job ID cleared from session storage.');
  }
};
