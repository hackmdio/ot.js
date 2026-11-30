var EditorSocketIOServer = require('../../lib/editor-socketio-server');

var DOC_ID = 'doc';
var ACK_DELAY = 20;

// A socket.io stand-in that records what each client receives, in order.
function createRoom () {
  var sockets = {};
  function createSocket (id) {
    var socket = {
      id: id,
      received: [],
      emit: function () {
        socket.received.push(Array.prototype.slice.call(arguments));
      },
      to: function () {
        return {
          emit: function () {
            var args = Array.prototype.slice.call(arguments);
            Object.keys(sockets).forEach(function (otherId) {
              if (otherId !== id) {
                sockets[otherId].received.push(args);
              }
            });
          }
        };
      }
    };
    socket.broadcast = socket;
    sockets[id] = socket;
    return socket;
  }
  return { createSocket: createSocket };
}

function createServer () {
  return new EditorSocketIOServer('abc', [], DOC_ID, null, null, null, ACK_DELAY);
}

function events (socket) {
  return socket.received.map(function (args) { return args[0] + ':' + args[args[0] === 'ack' ? 1 : 2]; });
}

exports.testDelaysAckForASingleUser = function (test) {
  var server = createServer();
  var room = createRoom();
  var a = room.createSocket('a');
  server.getClient('a');

  server.onOperation(a, 0, [3, 'd'], null);
  test.deepEqual(events(a), [], 'ack is held back while a is alone');

  setTimeout(function () {
    test.deepEqual(events(a), ['ack:1']);
    test.deepEqual(server.pendingAcks, {});
    test.done();
  }, ACK_DELAY * 3);
};

exports.testSendsHeldBackAckBeforeAnotherClientsOperation = function (test) {
  var server = createServer();
  var room = createRoom();
  var a = room.createSocket('a');
  server.getClient('a');

  // a types alone: its ack for revision 1 is delayed.
  server.onOperation(a, 0, [3, 'd'], null);

  // Another writer (such as a server-side agent) joins and edits at once.
  var b = room.createSocket('b');
  server.getClient('b');
  server.onOperation(b, 1, ['X', 4], null);

  // a must see its own ack (1) before b's operation (2), or its client
  // throws "Invalid revision." and stops syncing.
  test.deepEqual(events(a), ['ack:1', 'operation:2']);
  test.deepEqual(events(b), ['ack:2']);

  setTimeout(function () {
    test.deepEqual(events(a), ['ack:1', 'operation:2'], 'the flushed ack is not sent again');
    test.done();
  }, ACK_DELAY * 3);
};

exports.testDisconnectDropsHeldBackAck = function (test) {
  var server = createServer();
  var room = createRoom();
  var a = room.createSocket('a');
  server.getClient('a');

  server.onOperation(a, 0, [3, 'd'], null);
  server.onDisconnect(a);
  test.deepEqual(server.pendingAcks, {});

  setTimeout(function () {
    test.deepEqual(events(a), []);
    test.done();
  }, ACK_DELAY * 3);
};
