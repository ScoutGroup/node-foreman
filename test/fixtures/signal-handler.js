#!/usr/bin/env node
// Test fixture that handles signals and reports them
// Used for testing signal passthrough in foreman

var fs = require('fs');

var signalFile = process.env.SIGNAL_FILE || './signal-received.txt';

var signalReceived = false;

// Handle SIGINT
process.on('SIGINT', function() {
  signalReceived = true;
  try {
    fs.writeFileSync(signalFile, 'SIGINT');
    console.log('SIGINT received and file written');
  } catch(e) {
    console.error('Error writing SIGINT file:', e.message);
  }
  process.exit(0);
});

// Handle SIGTERM
process.on('SIGTERM', function() {
  signalReceived = true;
  try {
    fs.writeFileSync(signalFile, 'SIGTERM');
    console.log('SIGTERM received and file written');
  } catch(e) {
    console.error('Error writing SIGTERM file:', e.message);
  }
  process.exit(0);
});

// On Windows, child processes may be killed without signals
// Catch exit and write a marker file if no signal was received
process.on('exit', function(code) {
  if (!signalReceived && code === 0) {
    try {
      // Process exited cleanly but no signal - might be Windows child.kill() behavior
      fs.writeFileSync(signalFile, 'KILLED');
    } catch(e) {
      // Ignore errors on exit
    }
  }
});

// Keep the process alive
console.log('Signal handler process started (PID: ' + process.pid + ')');
var interval = setInterval(function() {
  // Do nothing, just keep alive
}, 1000);

// Allow node to exit when killed
interval.unref();
