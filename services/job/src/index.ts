import dotenv from 'dotenv';
import { sql } from './utils/db.js';
import app from './app.js';
import { connectKafka } from './producer.js';

dotenv.config();

connectKafka();

const PORT = process.env.PORT || 5088;

async function initDb(){
    try {
        await sql`
        DO $$
        BEGIN
            IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'job_type') THEN CREATE TYPE job_type AS ENUM ('Full_time', 'Part_time', 'Contract', 'Internship');
            END IF;
            IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'work_location') THEN CREATE TYPE work_location AS ENUM('On-site','Remote','Hybrid');
            END IF;
            IF NOT EXISTS (SELECT 1 FROM  pg_type WHERE typname = 'application_status') THEN CREATE TYPE application_status AS ENUM('Submitted','Rejected','Hired');
            END IF;
        END $$;
        `
        await sql`
        CREATE TABLE IF NOT EXISTS companies(
            company_id SERIAL PRIMARY KEY,
            name VARCHAR(255) NOT NULL UNIQUE,
            description TEXT NOT NULL,
            website VARCHAR(255) NOT NULL,
            logo VARCHAR(255) NOT NULL,
            logo_public_id VARCHAR(255) NOT NULL,
            recruiter_id INTEGER NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )
        `
        ;
        await sql`
        CREATE TABLE IF NOT EXISTS jobs(
            job_id SERIAL PRIMARY KEY,
            title VARCHAR(255) NOT NULL,
            description TEXT NOT NULL,
            salary NUMERIC(10,2),
            location VARCHAR(255) NOT NULL,
            job_type job_type NOT NULL,
            work_location work_location NOT NULL,
            company_id INTEGER NOT NULL REFERENCES companies(company_id) ON DELETE CASCADE,
            openings NUMERIC(3,1) NOT NULL,
            role VARCHAR(255) NOT NULL,
            posted_by_recruiter_id INTEGER NOT NULL,
            created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            is_active BOOLEAN DEFAULT true
            )`
            ;
        await sql`
            CREATE TABLE IF NOT EXISTS applications(
                application_id SERIAL PRIMARY KEY,
                job_id INTEGER NOT NULL REFERENCES jobs(job_id) ON DELETE CASCADE,
                applicant_id INTEGER NOT NULL,
                applicant_email VARCHAR(255) NOT NULL,
                status application_status DEFAULT 'Submitted',
                applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                resume VARCHAR(255) NOT NULL,
                subscribed BOOLEAN DEFAULT false,
                UNIQUE(job_id,applicant_id)
            )
        `
        ;
        console.log("Job service database tables checked and created successfully");
    } catch (error) {
        console.log("Error initializing job service database:",error)
        process.exit(1);
    }
}


initDb().then(()=>{
    app.listen(PORT,()=>{
        console.log(`Job service is running on port ${PORT}`);
    })
})


