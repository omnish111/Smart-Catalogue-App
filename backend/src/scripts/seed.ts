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
      email: (env.SEED_ADMIN_EMAIL ?? 'demo-admin@example.com').toLowerCase(),
      password: env.SEED_ADMIN_PASSWORD ?? 'ChangeMeAdmin#2026',
    },
    editor: {
      name: env.SEED_USER_NAME ?? 'Demo Editor',
      email: (env.SEED_USER_EMAIL ?? 'demo-user@example.com').toLowerCase(),
      password: env.SEED_USER_PASSWORD ?? 'ChangeMeUser#2026',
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
      name: 'Supima Crewneck T-Shirt',
      sku: 'CAT-TSH-101',
      gender: 'Male' as const,
      material: 'Cotton',
      category: 'T-shirt',
      description:
        'Combed Supima cotton crewneck tee tailored for a relaxed everyday drape. Pre-washed for softness, featuring reinforced collar ribbing and breathable 180 GSM jersey knit.',
      priceCents: 149900,
      stock: 18,
      status: 'active' as const,
      tags: ['t-shirt', 'cotton', 'casual', 'menswear', 'essentials'],
      images: [
        {
          id: 'seed-img-101',
          imageUrl: '/samples/wireless-headphones.svg',
          imageIsEnhanced: false,
          imagePreset: null,
          imageModel: null,
          isPrimary: true,
        },
      ],
      imageUrl: '/samples/wireless-headphones.svg',
      imageIsEnhanced: false,
      imagePreset: null,
      imageModel: null,
      ownerId: admin._id,
      translations: [
        {
          languageCode: 'es' as const,
          name: 'Camiseta de cuello redondo Supima',
          description:
            'Camiseta de algodón Supima peinado confeccionada con caída relajada para uso diario. Prelavada para mayor suavidad, con cuello acanalado reforzado.',
          updatedAt: new Date(),
        },
        {
          languageCode: 'hi' as const,
          name: 'सुपिमा क्रूनेक टी-शर्ट',
          description:
            'रोज़मर्रा के आरामदायक पहनने के लिए कॉम्ब्ड सुपिमा कॉटन क्रूनेक टी-शर्ट। मुलायम फिनिश और मजबूत रिब्ड कॉलर के साथ।',
          updatedAt: new Date(),
        },
      ],
    },
    {
      name: 'Handloom Linen Formal Shirt',
      sku: 'CAT-SHT-204',
      gender: 'Male' as const,
      material: 'Linen',
      category: 'Shirt',
      description:
        'Breathable pure linen button-down shirt woven for warm Indian weather. Finished with mother-of-pearl buttons, a crisp spread collar, and single-needle tailored seams.',
      priceCents: 249900,
      stock: 8,
      status: 'active' as const,
      tags: ['shirt', 'linen', 'formal', 'breathable', 'menswear'],
      images: [
        {
          id: 'seed-img-204',
          imageUrl: '/samples/ceramic-desk-lamp.svg',
          imageIsEnhanced: false,
          imagePreset: null,
          imageModel: null,
          isPrimary: true,
        },
      ],
      imageUrl: '/samples/ceramic-desk-lamp.svg',
      imageIsEnhanced: false,
      imagePreset: null,
      imageModel: null,
      ownerId: admin._id,
      translations: [
        {
          languageCode: 'fr' as const,
          name: 'Chemise habillée en lin tissé main',
          description:
            'Chemise boutonnée en pur lin respirant, idéale pour les climats chauds. Finitions soignées avec boutons en nacre et col italien.',
          updatedAt: new Date(),
        },
      ],
    },
    {
      name: 'Banarasi Silk Festive Sari',
      sku: 'CAT-SAR-308',
      gender: 'Female' as const,
      material: 'Silk',
      category: 'Saris',
      description:
        'Lustrous pure silk sari featuring delicate zari floral motifs along the pallu and border. Lightweight drape crafted for weddings, festivals, and ceremonial occasions.',
      priceCents: 749900,
      stock: 24,
      status: 'active' as const,
      tags: ['sari', 'silk', 'ethnic', 'festive', 'zari'],
      images: [
        {
          id: 'seed-img-308',
          imageUrl: '/samples/pour-over-kettle.svg',
          imageIsEnhanced: false,
          imagePreset: null,
          imageModel: null,
          isPrimary: true,
        },
      ],
      imageUrl: '/samples/pour-over-kettle.svg',
      imageIsEnhanced: false,
      imagePreset: null,
      imageModel: null,
      ownerId: editor._id,
      translations: [
        {
          languageCode: 'gu' as const,
          name: 'બનારસી સિલ્ક ફેસ્ટિવ સાડી',
          description:
            'પલ્લુ અને બોર્ડર પર નાજુક જરીના ફ્લોરલ ડિઝાઇન સાથેની ચમકદાર શુદ્ધ સિલ્ક સાડી. લગ્ન અને તહેવારો માટે ઉત્તમ.',
          updatedAt: new Date(),
        },
      ],
    },
    {
      name: 'Pleated Georgette Midi Dress',
      sku: 'CAT-DRS-412',
      gender: 'Female' as const,
      material: 'Georgette',
      category: 'Dress',
      description:
        'Flowy A-line midi dress tailored in lightweight georgette with soft cotton lining, a cinched waist tie, and subtle pleated movement from day to evening.',
      priceCents: 329900,
      stock: 6,
      status: 'active' as const,
      tags: ['dress', 'georgette', 'midi', 'womenswear', 'pleated'],
      images: [
        {
          id: 'seed-img-412',
          imageUrl: '/samples/canvas-backpack.svg',
          imageIsEnhanced: false,
          imagePreset: null,
          imageModel: null,
          isPrimary: true,
        },
      ],
      imageUrl: '/samples/canvas-backpack.svg',
      imageIsEnhanced: false,
      imagePreset: null,
      imageModel: null,
      ownerId: editor._id,
      translations: [],
    },
    {
      name: 'Organic Cotton Childwear Kurta Set',
      sku: 'CAT-CHD-509',
      gender: 'Male' as const,
      material: 'Organic Cotton',
      category: 'Childwear',
      description:
        'Soft, skin-friendly organic cotton kurta and pajama set designed for kids. Features breathable weave, gentle elastic waistband, and wooden button placket.',
      priceCents: 129900,
      stock: 4,
      status: 'active' as const,
      tags: ['childwear', 'kurta', 'organic-cotton', 'kids', 'ethnic'],
      images: [
        {
          id: 'seed-img-509',
          imageUrl: '/samples/mechanical-watch.svg',
          imageIsEnhanced: false,
          imagePreset: null,
          imageModel: null,
          isPrimary: true,
        },
      ],
      imageUrl: '/samples/mechanical-watch.svg',
      imageIsEnhanced: false,
      imagePreset: null,
      imageModel: null,
      ownerId: admin._id,
      translations: [],
    },
    {
      name: 'Selvedge Denim Utility Jacket',
      sku: 'CAT-JKT-615',
      gender: 'Female' as const,
      material: 'Denim',
      category: 'Jacket',
      description:
        'Structured mid-weight cotton denim jacket with contrast topstitching, brushed metal buttons, and dual chest pockets for effortless layering.',
      priceCents: 399900,
      stock: 32,
      status: 'non_active' as const,
      tags: ['jacket', 'denim', 'layering', 'outerwear', 'casual'],
      images: [
        {
          id: 'seed-img-615',
          imageUrl: '/samples/running-sneakers.svg',
          imageIsEnhanced: false,
          imagePreset: null,
          imageModel: null,
          isPrimary: true,
        },
      ],
      imageUrl: '/samples/running-sneakers.svg',
      imageIsEnhanced: false,
      imagePreset: null,
      imageModel: null,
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
