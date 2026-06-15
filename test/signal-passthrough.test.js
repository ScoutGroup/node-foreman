// Copyright IBM Corp. 2014,2016. All Rights Reserved.
// Node module: foreman
// This file is licensed under the MIT License.
// License text available at https://opensource.org/licenses/MIT

var assert = require('assert');
var rimraf = require('rimraf');
var fs     = require('fs');
var path   = require('path');
var spawn  = require('child_process').spawn;

var testDir = path.join(__dirname, 'signal-test-sandbox');
var signalFile = path.join(testDir, 'signal-received.txt');

// Clean up and create test directory
try {
  rimraf.sync(testDir);
} catch(e) {
  // Ignore EBUSY errors on Windows
}
if (!fs.existsSync(testDir)) {
  fs.mkdirSync(testDir);
}

var completedTests = 0;
var totalTests = 2;

function testSignal(signal, callback) {
  var procfilePath = path.join(testDir, 'Procfile');
  var signalHandlerPath = path.resolve(__dirname, 'fixtures', 'signal-handler.js');

  // Create a Procfile for this test (use forward slashes for cross-platform compatibility)
  var normalizedPath = signalHandlerPath.replace(/\\/g, '/');
  fs.writeFileSync(procfilePath, 'test: node ' + normalizedPath);

  // Start foreman
  var nfPath = path.resolve(__dirname, '..', 'nf.js');
  var foreman = spawn(process.execPath, [
    nfPath,
    'start',
    '-j', procfilePath,
    '-p', '9000'
  ], {
    cwd: testDir,
    env: Object.assign({}, process.env, {
      SIGNAL_FILE: signalFile
    }),
    stdio: ['ignore', 'pipe', 'pipe']
  });

  var output = '';
  var childStarted = false;

  foreman.stdout.on('data', function(data) {
    var str = data.toString();
    output += str;
    // Check if child process has started
    if (str.indexOf('Signal handler process started') !== -1) {
      childStarted = true;
    }
  });

  foreman.stderr.on('data', function(data) {
    output += data.toString();
  });

  // Wait for child to actually start
  var checkInterval = setInterval(function() {
    if (childStarted) {
      clearInterval(checkInterval);

      // Send signal to foreman
      console.log('Sending ' + signal + ' to foreman process (PID: ' + foreman.pid + ')');
      foreman.kill(signal);

      // Give it more time to propagate and write the file
      setTimeout(function() {
        try {
          // Check if signal was received by child or if child was terminated
          if (fs.existsSync(signalFile)) {
            var receivedSignal = fs.readFileSync(signalFile, 'utf8');
            // On Unix, we expect the actual signal. On Windows, child.kill() terminates the process.
            if (receivedSignal === signal) {
              console.log('✓ ' + signal + ' was correctly passed through to child process');
            } else if (receivedSignal === 'KILLED' && process.platform === 'win32') {
              console.log('✓ Child process was terminated when foreman received ' + signal + ' (Windows behavior)');
            } else {
              throw new Error('Expected ' + signal + ' but got ' + receivedSignal);
            }
          } else if (foreman.killed && process.platform === 'win32') {
            // On Windows, if foreman was killed and child terminated, that's acceptable
            console.log('✓ Child process was terminated when foreman received ' + signal + ' (Windows behavior)');
          } else {
            console.error('Signal file does not exist at: ' + signalFile);
            console.error('Foreman killed status:', foreman.killed);
            console.error('Output from foreman:');
            console.error(output);
            console.error('Checking test directory contents:');
            var files = fs.readdirSync(testDir);
            console.error('Files in test dir:', files);
            throw new Error('Signal file was not created - child may not have received ' + signal);
          }

          // Clean up for next test
          if (fs.existsSync(signalFile)) {
            fs.unlinkSync(signalFile);
          }

          completedTests++;
          callback();
        } catch(err) {
          console.error('✗ Test failed for ' + signal + ': ' + err.message);
          process.exit(1);
        }
      }, 2000);
    }
  }, 100);

  // Timeout after 5 seconds if child never starts
  setTimeout(function() {
    if (!childStarted) {
      clearInterval(checkInterval);
      console.error('✗ Child process never started');
      console.error('Output from foreman:');
      console.error(output);
      process.exit(1);
    }
  }, 5000);
}

// Test SIGINT passthrough
testSignal('SIGINT', function() {
  // Test SIGTERM passthrough
  testSignal('SIGTERM', function() {
    // Clean up
    try {
      rimraf.sync(testDir);
    } catch(e) {
      // Ignore cleanup errors
    }

    process.on('exit', function() {
      assert.equal(completedTests, totalTests, 'All signal tests should complete');
    });
  });
});
