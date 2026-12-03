import mongoose from 'mongoose';

export async function connectDb() {
  const { DB_USER, DB_PASS, MONGO_HOST, DB_NAME = 'dokkani', MONGO_URI } = process.env;
  let uri = MONGO_URI;
  if (!uri) {
    if (!MONGO_HOST) throw new Error('Set MONGO_URI or MONGO_HOST');
    const auth = DB_USER ? `${encodeURIComponent(DB_USER)}:${encodeURIComponent(DB_PASS || '')}@` : '';
    uri = `mongodb+srv://${auth}${MONGO_HOST}/${DB_NAME}?retryWrites=true&w=majority`;
  }
  mongoose.set('strictQuery', true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 20000 });
  console.log('mongo connected:', mongoose.connection.name);
  return mongoose.connection;
}
