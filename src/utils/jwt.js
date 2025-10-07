const jwt = require('jsonwebtoken');
const SECRET = process.env.JWT_SECRET;
if (!SECRET) throw new Error('JWT_SECRET missing');

function signJwt(payload, opts = { expiresIn: '7d' }) {
  return jwt.sign(payload, SECRET, opts);
}
function verifyJwt(token) {
  return jwt.verify(token, SECRET);
}

module.exports = { signJwt, verifyJwt };
