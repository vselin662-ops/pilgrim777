FROM runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04

WORKDIR /opt/nagrani-gpu
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

COPY worker_server.py start.sh ./
RUN chmod +x start.sh

EXPOSE 8000
CMD ["./start.sh"]
