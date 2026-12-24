require('dotenv').config({ path: require('path').join(__dirname, '../.env'), quiet: true });
const { testConnection, initializeDatabase } = require('../src/mongodb');
const { loginUser } = require('../src/services/authService');
const User = require('../src/models/User');

(async () => {
  await testConnection();
  await initializeDatabase();
  const u = await User.findByUsername('piptrade11@gmail.com');
  console.log('user:', u ? { username: u.username, id: String(u._id) } : null);
  try {
    await loginUser('piptrade11@gmail.com', 'wrong');
    console.log('unexpected success');
  } catch (e) {
    console.log('wrong password =>', e.message);
  }
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});