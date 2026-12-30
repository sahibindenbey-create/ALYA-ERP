-- Cari kartı: banka, kredi kartı (yalnızca son 4 hane), çek ve ödeme notu kayıtları
IF OBJECT_ID(N'dbo.CariKartKayit', N'U') IS NULL
CREATE TABLE dbo.CariKartKayit (
  KayitId INT IDENTITY PRIMARY KEY,
  CompanyId INT NOT NULL,
  CariId INT NOT NULL,
  Tur NVARCHAR(10) NOT NULL CHECK (Tur IN (N'Banka', N'Kart', N'Çek', N'Not')),
  BankaAdi NVARCHAR(100) NULL,
  Bilgi NVARCHAR(100) NULL,      -- IBAN, kart tipi veya çek no
  SonDort CHAR(4) NULL CHECK (SonDort LIKE '[0-9][0-9][0-9][0-9]'),
  Sahibi NVARCHAR(120) NULL,
  Tutar DECIMAL(18,2) NULL,
  VadeTarihi DATE NULL,
  Aciklama NVARCHAR(500) NULL,
  OlusturmaTarihi DATETIME2 NOT NULL DEFAULT SYSDATETIME()
);
