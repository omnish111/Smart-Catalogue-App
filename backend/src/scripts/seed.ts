import bcrypt from 'bcryptjs';
import { connectDatabase, disconnectDatabase } from '../config/db';
import { env } from '../config/env';
import { ProductModel } from '../models/product.model';
import { UserModel } from '../models/user.model';

const BCRYPT_ROUNDS = 12;

function getSeedCredentials() {
  if (env.isProduction) {
    if (
      !env.SEED_ADMIN_EMAIL ||
      !env.SEED_ADMIN_PASSWORD ||
      !env.SEED_USER_EMAIL ||
      !env.SEED_USER_PASSWORD
    ) {
      throw new Error(
        'In production, SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_USER_EMAIL, and SEED_USER_PASSWORD must be explicitly configured.',
      );
    }
  }

  return {
    admin: {
      name: env.SEED_ADMIN_NAME ?? 'Catalogue Admin',
      email: (env.SEED_ADMIN_EMAIL ?? 'admin@catalogue.local').toLowerCase(),
      password: env.SEED_ADMIN_PASSWORD ?? 'Admin1234!',
    },
    editor: {
      name: env.SEED_USER_NAME ?? 'Demo Editor',
      email: (env.SEED_USER_EMAIL ?? 'editor@catalogue.local').toLowerCase(),
      password: env.SEED_USER_PASSWORD ?? 'Editor1234!',
    },
  };
}

async function upsertUser(
  name: string,
  email: string,
  password: string,
  role: 'admin' | 'user',
) {
  let user = await UserModel.findOne({ email });
  if (!user) {
    const passwordHash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    user = await UserModel.create({
      name,
      email,
      passwordHash,
      role,
      isActive: true,
    });
    console.log(`Created ${role} user: ${email}`);
  } else {
    console.log(`User already exists (${role}): ${email}`);
  }
  return user;
}

async function seed(): Promise<void> {
  const creds = getSeedCredentials();
  await connectDatabase(env.MONGODB_URI);

  const admin = await upsertUser(
    creds.admin.name,
    creds.admin.email,
    creds.admin.password,
    'admin',
  );
  const editor = await upsertUser(
    creds.editor.name,
    creds.editor.email,
    creds.editor.password,
    'user',
  );

  const sampleProducts = [
    {
      name: 'Studio ANC Wireless Headphones',
      sku: 'CAT-AUD-101',
      category: 'Audio',
      description:
        'Over-ear wireless headphones tuned for natural vocal clarity and deep, controlled bass. Equipped with hybrid active noise cancellation, memory-foam cushions, and up to 40 hours of battery life per charge.',
      priceCents: 24900,
      stock: 18,
      status: 'active' as const,
      tags: ['audio', 'headphones', 'wireless', 'anc', 'studio'],
      imageUrl: '/samples/wireless-headphones.svg',
      ownerId: admin._id,
      translations: [
        {
          languageCode: 'es' as const,
          name: 'Auriculares inalámbricos Studio ANC',
          description:
            'Auriculares circumaurales inalámbricos afinados para una claridad vocal natural y graves controlados. Incluyen cancelación activa de ruido híbrida y hasta 40 horas de batería.',
          updatedAt: new Date(),
        },
        {
          languageCode: 'hi' as const,
          name: 'स्टूडियो एएनसी वायरलेस हेडफ़ोन',
          description:
            'प्राकृतिक आवाज़ की स्पष्टता और संतुलित बास के लिए ट्यून किए गए ओवर-ईयर वायरलेस हेडफ़ोन। हाइब्रिड नॉइज़ कैंसलेशन और 40 घंटे तक की बैटरी के साथ।',
          updatedAt: new Date(),
        },
      ],
    },
    {
      name: 'Ceramic Desk Lamp',
      sku: 'CAT-LGT-204',
      category: 'Lighting',
      description:
        'Warm ambient desk lamp pairing a brushed brass stem with a natural linen shade. Anchored by a wheel-thrown matte ceramic base that suits bedside tables, reading corners, and focused workspaces.',
      priceCents: 14500,
      stock: 8,
      status: 'active' as const,
      tags: ['lighting', 'ceramic', 'lamp', 'brass', 'workspace'],
      imageUrl: '/samples/ceramic-desk-lamp.svg',
      ownerId: admin._id,
      translations: [
        {
          languageCode: 'fr' as const,
          name: 'Lampe de bureau en céramique',
          description:
            'Lampe de bureau chaleureuse associant une tige en laiton brossé et un abat-jour en lin naturel sur un socle en céramique mate.',
          updatedAt: new Date(),
        },
      ],
    },
    {
      name: 'Precision Pour-Over Kettle',
      sku: 'CAT-KTC-308',
      category: 'Kitchen & Dining',
      description:
        'Matte stainless steel gooseneck kettle engineered for slow, controlled pours. Features a balanced ergonomic handle, built-in lid thermometer, and induction-ready triple-layer base.',
      priceCents: 8900,
      stock: 24,
      status: 'active' as const,
      tags: ['coffee', 'kettle', 'pour-over', 'kitchen', 'gooseneck'],
      imageUrl: '/samples/pour-over-kettle.svg',
      ownerId: editor._id,
      translations: [
        {
          languageCode: 'gu' as const,
          name: 'પ્રિસિઝન પોર-ઓવર કેટલ',
          description:
            'ધીમા અને નિયંત્રિત પોરિંગ માટે બનાવેલી મેટ સ્ટેનલેસ સ્ટીલ ગૂઝનેક કેટલ. તેમાં સંતુલિત હેન્ડલ અને ઇન-બિલ્ટ થર્મોમીટર છે.',
          updatedAt: new Date(),
        },
      ],
    },
    {
      name: 'Waxed Canvas Day Backpack',
      sku: 'CAT-BAG-412',
      category: 'Accessories',
      description:
        'Weather-resistant waxed canvas commuter pack with vegetable-tanned leather straps, a padded 15-inch laptop compartment, and brass hardware built to develop character over years of daily travel.',
      priceCents: 16800,
      stock: 6,
      status: 'active' as const,
      tags: ['backpack', 'canvas', 'travel', 'commuter', 'everyday-carry'],
      imageUrl: '/samples/canvas-backpack.svg',
      ownerId: editor._id,
      translations: [],
    },
    {
      name: 'Heritage Mechanical Watch',
      sku: 'CAT-WTC-509',
      category: 'Watches',
      description:
        'Automatic field wristwatch housed in a 38mm brushed steel case with domed sapphire crystal and exhibition caseback. Powered by a reliable 42-hour power reserve movement on a supple leather strap.',
      priceCents: 38500,
      stock: 4,
      status: 'active' as const,
      tags: ['watch', 'mechanical', 'automatic', 'sapphire', 'accessories'],
      imageUrl: '/samples/mechanical-watch.svg',
      ownerId: admin._id,
      translations: [],
    },
    {
      name: 'Aero Knit Running Sneakers',
      sku: 'CAT-FTW-615',
      category: 'Footwear',
      description:
        'Lightweight daily trainers featuring a breathable engineered knit upper, responsive dual-density midsole foam, and high-grip recycled rubber outsole for smooth road miles.',
      priceCents: 12900,
      stock: 32,
      status: 'draft' as const,
      tags: ['sneakers', 'running', 'footwear', 'knit', 'lightweight'],
      imageUrl: '/samples/running-sneakers.svg',
      ownerId: editor._id,
      translations: [],
    },
  ];

  for (const item of sampleProducts) {
    await ProductModel.findOneAndUpdate(
      { sku: item.sku },
      { $setOnInsert: item },
      { upsert: true, new: true },
    );
  }

  console.log(`Seed complete. Verified ${sampleProducts.length} sample products.`);
  await disconnectDatabase();
}

seed().catch(async (err) => {
  console.error('Seed failed:', err instanceof Error ? err.message : err);
  await disconnectDatabase().catch(() => undefined);
  process.exit(1);
});
