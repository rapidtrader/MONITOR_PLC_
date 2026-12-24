const { optionalAuth } = require('./requireAuth');
const { enrichAuthModules } = require('./enrichAuthModules');

/** Read APIs: attach auth + fresh modules/machines from DB when Bearer token sent. */
const scopedApiAuth = [optionalAuth, enrichAuthModules];

module.exports = { scopedApiAuth };